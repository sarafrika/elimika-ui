import 'server-only';

import type { Session } from 'next-auth';
import { cache } from 'react';
import type { UserDomain } from '@/lib/types';
import { auth } from '@/services/auth';
import type { AccountStatus, User } from '@/services/client';
import { getCurrentAccountStatus } from '@/services/client/sdk.gen';
import { fetchCurrentUser } from '@/services/user/current-user';
import { normalizeStoredUserDomain } from '@/src/features/dashboard/lib/active-domain-storage';
import {
  dashboardUrl,
  domainToRouteSegment,
  type RoleSegment,
} from '@/src/features/dashboard/lib/dashboard-url';
import { hasOrganisationAdminAffiliation } from '@/src/features/dashboard/lib/org-admin-affiliation';
import {
  awaitingApprovalPath,
  sameReviewDomain,
} from '@/src/features/onboarding/lib/application-review';
import { needsInitialOnboarding } from '@/src/features/onboarding/lib/initial-onboarding';

/** The slice of the user record the guards route on. */
type IdentityUser = {
  domains: UserDomain[];
  hasOrganisationAffiliation: boolean;
};

/**
 * Who is asking, and can we tell?
 *
 * `unavailable` is the whole point: a timed-out `/me` used to return null, which
 * every caller read as "signed out" and answered with a redirect to `/`. A slow
 * API therefore logged people out at random.
 */
type Identity =
  | { status: 'anonymous' }
  | { status: 'authenticated'; user: IdentityUser; fromToken: boolean }
  | { status: 'unavailable' };

type DashboardEntryResolution = {
  redirectTo: string;
  activeDomain: UserDomain | null;
};

type DashboardGuardResolution = {
  redirectTo: string | null;
  activeDomain: UserDomain | null;
  /** True when identity could not be read; render a retry rather than bouncing. */
  unavailable?: boolean;
};

function toIdentityUser(user: User): IdentityUser {
  const rawDomains = Array.isArray(user.user_domain)
    ? user.user_domain
    : user.user_domain
      ? [user.user_domain]
      : [];
  return {
    domains: normalizeDomains(rawDomains),
    hasOrganisationAffiliation: hasOrganisationAdminAffiliation(user.organisation_affiliations),
  };
}

/** One cookie decrypt (and token refresh) per request, shared by guard and layout. */
export const getRequestSession = cache(async () => auth());

function normalizeDomains(rawDomains: readonly unknown[]) {
  return Array.from(
    new Set(
      rawDomains
        .map(domain => (typeof domain === 'string' ? normalizeStoredUserDomain(domain) : null))
        .filter((domain): domain is UserDomain => Boolean(domain))
    )
  );
}

/** The full `/me` record, fetched at most once per request (guard fallback and bootstrap). */
const fetchCurrentUserRecord = cache(async () => fetchCurrentUser());

/** Ask the API directly. Shared per request by `cache`, like the token read. */
const fetchIdentity = cache(async (): Promise<Identity> => {
  try {
    const user = await fetchCurrentUserRecord();
    return user
      ? { status: 'authenticated', user: toIdentityUser(user), fromToken: false }
      : { status: 'unavailable' };
  } catch {
    return { status: 'unavailable' };
  }
});

// One lookup per request, read from the session token's stamped identity (no network).
// Only a token issued before that stamp existed falls back to `/me`.
const resolveIdentity = cache(async (): Promise<Identity> => {
  // `auth()` throws on a malformed cookie; one we cannot read means anonymous, not broken.
  let session: Session | null = null;
  try {
    session = await getRequestSession();
  } catch {
    return { status: 'anonymous' };
  }

  if (!session?.user?.email) {
    return { status: 'anonymous' };
  }

  if (session.identity) {
    return {
      status: 'authenticated',
      fromToken: true,
      user: {
        domains: normalizeDomains(session.identity.domains),
        hasOrganisationAffiliation: session.identity.hasOrganisationAffiliation,
      },
    };
  }

  return fetchIdentity();
});

// Trust the token, but confirm a bounce against `/me`: the token can lag a fresh
// onboarding, and a stale "no such role" must not redirect someone who now holds it.
async function decide<T>(
  evaluate: (identity: Identity) => T,
  isBounce: (result: T) => boolean
): Promise<T> {
  const identity = await resolveIdentity();
  const result = evaluate(identity);
  if (identity.status !== 'authenticated' || !identity.fromToken || !isBounce(result)) {
    return result;
  }
  const fresh = await fetchIdentity();
  return fresh.status === 'authenticated' ? evaluate(fresh) : result;
}

/** A role the caller applied for that is still under review or was turned down. */
export type OpenApplication = {
  domain: UserDomain;
  status: string;
  reason: string | null;
};

/** Approval is read fresh once per request; stale session roles cannot grant access. */
const fetchAccountReview = cache(async (): Promise<AccountStatus | null> => {
  try {
    const { data, error } = await getCurrentAccountStatus({
      security: [{ scheme: 'bearer', type: 'http' }],
      next: { revalidate: 0 },
    });
    if (error || data?.error || data?.success === false) return null;
    return data?.data ?? null;
  } catch {
    return null;
  }
});

/** Applications not yet approved, including rejected applications with review feedback. */
const fetchOpenApplications = cache(async (): Promise<OpenApplication[]> => {
  const account = await fetchAccountReview();
  return (account?.domain_applications ?? []).flatMap(application => {
    const domain = normalizeStoredUserDomain(application.domain);
    if (!domain || !application.status || application.status === 'APPROVED') return [];
    if (account?.approved_domains?.some(approved => sameReviewDomain(approved, domain))) return [];
    return [{ domain, status: application.status, reason: application.review_reason ?? null }];
  });
});

/** The application to show: the preferred role's first, then anything still pending. */
function pickApplication(applications: OpenApplication[], preferred: UserDomain | null) {
  return (
    applications.find(application =>
      sameReviewDomain(application.domain, preferred ?? undefined)
    ) ??
    applications.find(application => application.status === 'PENDING') ??
    applications[0] ??
    null
  );
}

/** The domain to act as, given what the viewer holds and what they last chose. */
function pickActiveDomain(domains: UserDomain[], preferred: UserDomain | null) {
  if (preferred && domains.includes(preferred)) return preferred;
  return domains[0] ?? null;
}

function needsOrganisationOnboarding(user: IdentityUser, domain: UserDomain | null) {
  return (
    (domain === 'organisation' || domain === 'organisation_user') &&
    !user.hasOrganisationAffiliation
  );
}

/**
 * Where `/dashboard` sends the caller.
 *
 * It answers with the role overview directly. It used to answer with
 * `/dashboard/switch/<domain>`, which set the active-dashboard cookie and
 * redirected again — three requests to open one page, and the whole layout stack
 * re-resolved identity on each. The entry now sets that cookie on its own
 * response, so the switch route is only for a deliberate role change.
 */
export async function resolveDashboardEntryTarget(
  preferredDomain: UserDomain | null,
  nextPath = 'overview'
): Promise<DashboardEntryResolution> {
  const result = await decide(
    identity => evaluateEntryTarget(identity, preferredDomain, nextPath),
    result => result.redirectTo.startsWith('/awaiting-approval')
  );
  if (result.redirectTo === '/') return result;
  const account = await fetchAccountReview();
  if (!account)
    return { redirectTo: awaitingApprovalPath(preferredDomain ?? undefined), activeDomain: null };
  if (needsInitialOnboarding(account)) return { redirectTo: '/onboarding', activeDomain: null };
  const approved = account.approved_domains ?? [];
  // Existing domains and applications continue through their dashboard or review flow.
  // Approved roles still pass through the layout and role guards at their target.
  if (result.redirectTo.startsWith('/awaiting-approval')) {
    const domain = normalizeStoredUserDomain(
      approved.find(domain => sameReviewDomain(domain, preferredDomain ?? undefined)) ?? approved[0]
    );
    return domain
      ? { redirectTo: dashboardUrl(domain, nextPath), activeDomain: domain }
      : { redirectTo: awaitingApprovalPath(preferredDomain ?? undefined), activeDomain: null };
  }
  const requestedDomain = preferredDomain ?? result.activeDomain;
  if (requestedDomain && approved.some(domain => sameReviewDomain(domain, requestedDomain)))
    return result;
  const application = pickApplication(await fetchOpenApplications(), requestedDomain);
  return application
    ? { redirectTo: awaitingApprovalPath(application.domain), activeDomain: application.domain }
    : approved.length
      ? result
      : { redirectTo: awaitingApprovalPath(preferredDomain ?? undefined), activeDomain: null };
}

function evaluateEntryTarget(
  identity: Identity,
  preferredDomain: UserDomain | null,
  nextPath: string
): DashboardEntryResolution {
  if (identity.status === 'anonymous') {
    return { redirectTo: '/', activeDomain: null };
  }

  // Missing identity must not send a signed-in dashboard viewer back to onboarding.
  // The account review below can recover an approved role from the API.
  if (identity.status === 'unavailable') {
    return { redirectTo: awaitingApprovalPath(preferredDomain ?? undefined), activeDomain: null };
  }

  const { user } = identity;
  const { domains } = user;
  if (!domains.length) {
    return { redirectTo: awaitingApprovalPath(preferredDomain ?? undefined), activeDomain: null };
  }

  const activeDomain = pickActiveDomain(domains, preferredDomain);

  if (!activeDomain) {
    return { redirectTo: awaitingApprovalPath(preferredDomain ?? undefined), activeDomain: null };
  }

  if (needsOrganisationOnboarding(user, activeDomain)) {
    return { redirectTo: awaitingApprovalPath(activeDomain ?? undefined), activeDomain };
  }

  return {
    redirectTo: dashboardUrl(activeDomain, nextPath),
    activeDomain,
  };
}

export async function resolveDashboardGuard(
  preferredDomain: UserDomain | null
): Promise<DashboardGuardResolution> {
  const result = await decide(
    identity => evaluateGuard(identity, preferredDomain),
    result => result.redirectTo !== null || Boolean(result.unavailable)
  );
  if (result.redirectTo === '/') return result;
  const account = await fetchAccountReview();
  if (needsInitialOnboarding(account)) return { redirectTo: '/onboarding', activeDomain: null };
  if (!account)
    return { redirectTo: awaitingApprovalPath(preferredDomain ?? undefined), activeDomain: null };
  const approved = account.approved_domains ?? [];
  const requestedDomain = preferredDomain ?? result.activeDomain;
  if (requestedDomain && approved.some(domain => sameReviewDomain(domain, requestedDomain)))
    return result;
  const application = pickApplication(await fetchOpenApplications(), requestedDomain);
  if (application)
    return {
      redirectTo: awaitingApprovalPath(application.domain),
      activeDomain: application.domain,
    };
  // Missing profile data with no pending application still shows a retry for an existing account.
  if (result.unavailable) return result;
  return approved.length
    ? result
    : { redirectTo: null, activeDomain: result.activeDomain, unavailable: true };
}

function evaluateGuard(
  identity: Identity,
  preferredDomain: UserDomain | null
): DashboardGuardResolution {
  if (identity.status === 'anonymous') {
    return { redirectTo: '/', activeDomain: null };
  }

  // Hold the page rather than redirect: bouncing a signed-in viewer to `/` because
  // one call timed out is the spurious logout this whole type exists to prevent.
  if (identity.status === 'unavailable') {
    return { redirectTo: null, activeDomain: preferredDomain, unavailable: true };
  }

  const { user } = identity;
  const { domains } = user;
  if (!domains.length) {
    return { redirectTo: null, activeDomain: null, unavailable: true };
  }

  const activeDomain = pickActiveDomain(domains, preferredDomain);

  if (needsOrganisationOnboarding(user, activeDomain)) {
    return { redirectTo: null, activeDomain, unavailable: true };
  }

  return { redirectTo: null, activeDomain };
}

type RoleAccessResolution = {
  /** A path to redirect to, or null when the viewer may see this role segment. */
  redirectTo: string | null;
  /** The viewer's own domain that satisfies this segment, when access is granted. */
  matchedDomain: UserDomain | null;
  /** Organisation segment only: not an org admin. Show a no-access page; link home here. */
  deniedHomeHref?: string;
  /** Admin segment only: a course moderator who is not also an admin; course review is all they may see. */
  moderatorOnly?: boolean;
};

/**
 * Guard used by each role segment's layout (`/dashboard/<segment>/...`). Replaces
 * the old cookie-driven slot selection: access is now decided by the URL segment +
 * the viewer's real `user_domain[]`, not by a stored active-dashboard cookie.
 *
 * A viewer may see a segment iff one of their domains maps to it (so the
 * `organisation` segment is satisfied by either `organisation` or
 * `organisation_user`). Otherwise they are redirected to their own default
 * dashboard rather than shown a 404.
 */
export async function assertRoleAccess(segment: RoleSegment): Promise<RoleAccessResolution> {
  const result = await decide(
    identity => evaluateRoleAccess(identity, segment),
    result => result.redirectTo !== null
  );
  if (result.redirectTo === '/') return result;
  const account = await fetchAccountReview();
  if (!account) return { redirectTo: '/awaiting-approval', matchedDomain: null };
  if (needsInitialOnboarding(account)) return { redirectTo: '/onboarding', matchedDomain: null };
  if (
    account.approved_domains?.some(domain => {
      const normalized = normalizeStoredUserDomain(domain);
      return normalized && domainToRouteSegment(normalized) === segment;
    })
  )
    return result;
  const application = (await fetchOpenApplications()).find(
    open => domainToRouteSegment(open.domain) === segment
  );
  if (application)
    return { redirectTo: awaitingApprovalPath(application.domain), matchedDomain: null };
  if (!result.redirectTo || result.matchedDomain)
    return { redirectTo: '/awaiting-approval', matchedDomain: null };
  // Students, instructors and parents get a clear no-access page, not a silent bounce.
  if (segment === 'organisation' && result.redirectTo !== '/') {
    return { redirectTo: null, matchedDomain: null, deniedHomeHref: result.redirectTo };
  }
  return result;
}

function evaluateRoleAccess(identity: Identity, segment: RoleSegment): RoleAccessResolution {
  if (identity.status === 'anonymous') {
    return { redirectTo: '/', matchedDomain: null };
  }

  // The root dashboard layout already decided to hold this render; do not
  // second-guess it with a redirect built on the same missing answer.
  if (identity.status === 'unavailable') {
    return { redirectTo: null, matchedDomain: null };
  }

  const { user } = identity;
  const { domains } = user;
  if (!domains.length) {
    return { redirectTo: '/awaiting-approval', matchedDomain: null };
  }

  // An admin who is also a moderator enters as the admin.
  const matchedDomain =
    (segment === 'admin' && domains.includes('admin') ? 'admin' : null) ??
    domains.find(domain => domainToRouteSegment(domain) === segment) ??
    null;

  if (!matchedDomain) {
    // Viewer lacks this role — send them to their own default dashboard. Never to
    // `/dashboard`: that resolves back into this stack and loops.
    const [primaryDomain] = domains;
    return {
      redirectTo: primaryDomain ? dashboardUrl(primaryDomain, 'overview') : '/awaiting-approval',
      matchedDomain: null,
    };
  }

  if (segment === 'organisation' && !user.hasOrganisationAffiliation) {
    return { redirectTo: '/awaiting-approval', matchedDomain };
  }

  return { redirectTo: null, matchedDomain, moderatorOnly: matchedDomain === 'moderator' };
}
