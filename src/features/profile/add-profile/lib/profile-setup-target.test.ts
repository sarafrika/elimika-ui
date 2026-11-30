import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AccountStatus } from '@/services/client';
import { profileSetupTarget } from './profile-setup-target';

const account: AccountStatus = {
  account_state: 'ACTIVE',
  approved_domains: ['organisation_user'],
  domain_applications: [
    { domain: 'organisation_user', status: 'APPROVED' },
    { domain: 'course_creator', status: 'PENDING' },
  ],
};

test('an approved organisation does not send a pending creator into a new profile form', () => {
  assert.deepEqual(
    profileSetupTarget(account, 'course_creator', ['organisation_user', 'course_creator']),
    {
      approved: false,
      continuing: true,
      href: '/onboarding/course-creator',
    }
  );
  assert.equal(profileSetupTarget(account, 'organisation').approved, true);
});

test('both new profiles and existing unapproved memberships open onboarding', () => {
  assert.deepEqual(profileSetupTarget(account, 'instructor'), {
    approved: false,
    continuing: false,
    href: '/onboarding/instructor',
  });
  assert.deepEqual(profileSetupTarget(account, 'instructor', ['instructor']), {
    approved: false,
    continuing: true,
    href: '/onboarding/instructor',
  });
});

test('an explicit nonapproved application takes precedence over stale approved domains', () => {
  for (const status of ['PENDING', 'REJECTED', 'CHANGES_REQUESTED', 'SUSPENDED'] as const) {
    const target = profileSetupTarget(
      {
        approved_domains: ['course_creator'],
        domain_applications: [{ domain: 'course_creator', status }],
      },
      'course_creator'
    );
    assert.equal(target.approved, false);
    assert.equal(target.href, '/onboarding/course-creator');
  }
});

test('every new profile opens its corresponding onboarding page', () => {
  for (const [domain, href] of [
    ['student', '/onboarding/student'],
    ['instructor', '/onboarding/instructor'],
    ['course_creator', '/onboarding/course-creator'],
    ['organisation_user', '/onboarding/organisation'],
  ]) {
    assert.equal(profileSetupTarget({}, domain ?? '').href, href);
  }
});
