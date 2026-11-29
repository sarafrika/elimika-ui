import type { QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { UserDomain } from '@/lib/types';
import {
  getCurrentAccountStatusQueryKey,
  getDomainOnboardingQueryKey,
  getSessionBootstrapQueryKey,
} from '@/services/client/@tanstack/react-query.gen';
import { awaitingApprovalPath, reviewDomain } from './application-review';

/**
 * Navigate before refreshing session identity, which remounts the onboarding steps.
 * The waiting screen reads fresh status and handles both pending and approved profiles.
 */
export async function routeAfterDomainOnboarding(
  domain: UserDomain,
  label: string,
  navigate: (path: string) => void,
  queryClient: QueryClient,
  announce = true
) {
  const queryKeys = [
    getCurrentAccountStatusQueryKey(),
    getDomainOnboardingQueryKey({ path: { domain: reviewDomain(domain) } }),
    getSessionBootstrapQueryKey(),
  ];
  // Discard reads started before submission; refetch only after the destination mounts.
  await Promise.all(queryKeys.map(queryKey => queryClient.cancelQueries({ queryKey })));
  await Promise.all(
    queryKeys.map(queryKey => queryClient.invalidateQueries({ queryKey, refetchType: 'none' }))
  );

  if (announce) {
    toast.success(`${label} application submitted successfully.`);
  }
  navigate(awaitingApprovalPath(domain));
}
