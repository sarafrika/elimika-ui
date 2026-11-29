import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import {
  getCurrentAccountStatusQueryKey,
  getDomainOnboardingQueryKey,
  getSessionBootstrapQueryKey,
} from '@/services/client/@tanstack/react-query.gen';
import { routeAfterDomainOnboarding } from './after-domain-onboarding';
import { reviewDomain } from './application-review';

test('every profile goes directly to application status and invalidates pre-submission data', async () => {
  for (const domain of [
    'student',
    'instructor',
    'course_creator',
    'organisation',
    'organisation_user',
    'parent',
  ] as const) {
    const queryClient = new QueryClient();
    const keys = [
      getCurrentAccountStatusQueryKey(),
      getDomainOnboardingQueryKey({ path: { domain: reviewDomain(domain) } }),
      getSessionBootstrapQueryKey(),
    ];
    for (const queryKey of keys) queryClient.setQueryData(queryKey, { data: {} });
    const unrelatedKey = getDomainOnboardingQueryKey({ path: { domain: 'unrelated' } });
    queryClient.setQueryData(unrelatedKey, { data: {} });
    const destinations: string[] = [];

    await routeAfterDomainOnboarding(
      domain,
      domain,
      path => {
        for (const queryKey of keys) {
          assert.equal(queryClient.getQueryState(queryKey)?.isInvalidated, true);
          assert.equal(queryClient.getQueryState(queryKey)?.fetchStatus, 'idle');
        }
        destinations.push(path);
      },
      queryClient,
      false
    );

    assert.deepEqual(destinations, [`/awaiting-approval?domain=${reviewDomain(domain)}`]);
    assert.equal(queryClient.getQueryState(unrelatedKey)?.isInvalidated, false);
    queryClient.clear();
  }
});

test('an account-status read started before submission cannot overwrite the destination cache', async () => {
  const queryClient = new QueryClient();
  const queryKey = getCurrentAccountStatusQueryKey();
  const emptyAccount = { data: { approved_domains: [], domain_applications: [] } };
  queryClient.setQueryData(queryKey, emptyAccount);
  let finishOldRead: (value: typeof emptyAccount) => void = () => {};
  const oldRead = queryClient
    .fetchQuery({
      queryKey,
      staleTime: 0,
      queryFn: () =>
        new Promise<typeof emptyAccount>(resolve => {
          finishOldRead = resolve;
        }),
    })
    .catch(() => undefined);

  await routeAfterDomainOnboarding('instructor', 'Instructor', () => {}, queryClient, false);
  const submittedAccount = {
    data: { approved_domains: [], domain_applications: [{ domain: 'instructor', status: 'PENDING' }] },
  };
  queryClient.setQueryData(queryKey, submittedAccount);
  finishOldRead(emptyAccount);
  await oldRead;

  assert.deepEqual(queryClient.getQueryData(queryKey), submittedAccount);
  queryClient.clear();
});
