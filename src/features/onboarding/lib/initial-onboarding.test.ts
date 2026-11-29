import assert from 'node:assert/strict';
import { test } from 'node:test';
import { needsInitialOnboarding } from './initial-onboarding';

test('a confirmed account with no active domains or applications starts onboarding', () => {
  assert.equal(needsInitialOnboarding({ approved_domains: [], domain_applications: [] }), true);
});

test('existing applications and active domains do not restart onboarding', () => {
  assert.equal(
    needsInitialOnboarding({ approved_domains: ['parent'], domain_applications: [] }),
    false
  );
  for (const status of ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'] as const) {
    assert.equal(
      needsInitialOnboarding({
        approved_domains: [],
        domain_applications: [{ domain: 'student', status }],
      }),
      false
    );
  }
});

test('missing or incomplete account responses do not imply an empty account', () => {
  for (const account of [
    null,
    undefined,
    {},
    { approved_domains: [] },
    { domain_applications: [] },
  ]) {
    assert.equal(needsInitialOnboarding(account), false);
  }
});
