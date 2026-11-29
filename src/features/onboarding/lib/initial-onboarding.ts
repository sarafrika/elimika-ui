import type { AccountStatus } from '@/services/client/types.gen';

/** Only a confirmed empty account should start onboarding; unavailable data must not. */
export function needsInitialOnboarding(account: AccountStatus | null | undefined): boolean {
  if (!account) return false;
  return (
    Array.isArray(account.approved_domains) &&
    account.approved_domains.length === 0 &&
    Array.isArray(account.domain_applications) &&
    account.domain_applications.length === 0
  );
}
