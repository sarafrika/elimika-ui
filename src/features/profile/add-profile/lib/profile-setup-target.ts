import type { AccountStatus } from '@/services/client';
import { registrationPath } from '@/src/features/onboarding/lib/application-draft';
import { sameReviewDomain } from '@/src/features/onboarding/lib/application-review';

/** Membership can exist before approval; resolve setup for the selected domain only. */
export function profileSetupTarget(
  account: AccountStatus,
  domain: string,
  existingDomains: readonly string[] = []
) {
  const application = account.domain_applications?.find(item =>
    sameReviewDomain(item.domain, domain)
  );
  const approved = application?.status
    ? application.status === 'APPROVED'
    : Boolean(account.approved_domains?.some(item => sameReviewDomain(item, domain)));
  const continuing =
    !approved &&
    (Boolean(application) || existingDomains.some(item => sameReviewDomain(item, domain)));
  return {
    approved,
    continuing,
    href: registrationPath(domain),
  };
}
