'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import type { UserDomain } from '@/lib/types';
import { getDashboardStorageKey } from '@/lib/utils';
import { ArrowLeft, LayoutDashboard } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { SignOutButton } from '@/src/features/auth/SignOutButton';
import { STALE_TIMES } from '@/lib/query-client';
import { getCurrentAccountStatusOptions } from '@/services/client/@tanstack/react-query.gen';
import { useUserProfile } from '@/src/features/profile/context/profile-context';
import {
  buildDashboardSwitchPath,
  normalizeStoredUserDomain,
  readPersistedDashboardDomain,
} from '@/src/features/dashboard/lib/active-domain-storage';
import { awaitingApprovalPath, sameReviewDomain } from '../lib/application-review';
import { requireApiData } from '../lib/user-onboarding';

/** Keep the pending application reachable throughout onboarding navigation, and a way to sign out. */
export function ReturnToApplication() {
  const user = useUserProfile();
  const pathname = usePathname();
  const [activeDomain, setActiveDomain] = useState<UserDomain | null>(null);
  useEffect(() => {
    if (!user?.uuid) {
      setActiveDomain(null);
      return;
    }
    try {
      setActiveDomain(readPersistedDashboardDomain(getDashboardStorageKey(user.uuid)));
    } catch {
      setActiveDomain(null);
    }
  }, [user?.uuid, pathname]);
  const searchParams = useSearchParams();
  const { data } = useQuery({
    ...getCurrentAccountStatusOptions(),
    enabled: !!user?.uuid,
    staleTime: STALE_TIMES.live,
    select: response => requireApiData(response),
    retry: false,
  });
  const approvedDomains = useMemo(
    () =>
      (data?.approved_domains ?? []).flatMap(domain => {
        const normalized = normalizeStoredUserDomain(domain);
        const application = data?.domain_applications?.find(item =>
          sameReviewDomain(item.domain, domain)
        );
        return normalized && (!application?.status || application.status === 'APPROVED')
          ? [normalized]
          : [];
      }),
    [data?.approved_domains, data?.domain_applications]
  );
  const dashboardDomain =
    approvedDomains.find(domain => sameReviewDomain(domain, activeDomain ?? undefined)) ??
    approvedDomains[0];
  const routeDomain = pathname.split('/')[2]?.replace('course-creator', 'course_creator');
  const preferredDomain = normalizeStoredUserDomain(searchParams.get('domain') ?? routeDomain);
  const applications =
    data?.domain_applications?.filter(
      application => application.status && application.status !== 'APPROVED'
    ) ?? [];
  const application =
    applications.find(item => sameReviewDomain(item.domain, preferredDomain ?? undefined)) ??
    applications.find(item => item.status === 'PENDING') ??
    applications[0];

  const returnDomain = pathname !== '/onboarding/skills-wallet' ? application?.domain : undefined;

  return (
    <div className='bg-background px-4 pt-6'>
      <div className='mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3'>
        {returnDomain ? (
          <Button asChild variant='outline' size='sm'>
            <Link href={awaitingApprovalPath(returnDomain)}>
              <ArrowLeft className='size-4' aria-hidden='true' />
              Return to application
            </Link>
          </Button>
        ) : null}
        <div className='ml-auto flex flex-wrap items-center gap-3'>
          {dashboardDomain ? (
            <Button asChild variant='outline' size='sm'>
              <Link href={buildDashboardSwitchPath(dashboardDomain)}>
                <LayoutDashboard className='size-4' aria-hidden='true' />
                Go to dashboard
              </Link>
            </Button>
          ) : null}
          <SignOutButton />
        </div>
      </div>
    </div>
  );
}
