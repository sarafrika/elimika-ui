import { expect, test } from '@playwright/test';
import { ADMIN, COURSE, ORG, TRAINERS } from '../fixtures/organisation';
import { MockApi, paged } from '../support/api';
import { signIn } from '../support/session';

function profileApi() {
  const publicClass = {
    uuid: '00000000-0000-4000-8000-0000000000c1',
    title: 'Piano for beginners',
    organisation_uuid: ORG,
    course_uuid: COURSE,
    default_instructor_uuid: TRAINERS.antony.uuid,
    class_visibility: 'PUBLIC',
    is_active: true,
    session_format: 'INDIVIDUAL',
    location_type: 'IN_PERSON',
    location_name: 'Music studio',
    default_start_time: '2026-12-01T10:00:00Z',
    default_end_time: '2026-12-01T11:00:00Z',
  };
  return new MockApi()
    .get(new RegExp(`^/api/v1/organisations/${ORG}$`), {
      uuid: ORG,
      name: 'Harmony Music Academy',
      active: true,
      description: '<p>Learn, perform and grow with experienced instructors.</p>',
      admin_verified: true,
      location: 'Nairobi',
      country: 'Kenya',
      organisation_type: 'SCHOOL_OR_TRAINING_INSTITUTION',
      licence_no: 'HMA-123',
    })
    .get(new RegExp(`^/api/v1/classes/organisation/${ORG}$`), [
      { class_definition: publicClass },
      {
        class_definition: {
          ...publicClass,
          uuid: 'private',
          title: 'Private staff class',
          class_visibility: 'PRIVATE',
        },
      },
      {
        class_definition: {
          ...publicClass,
          uuid: 'inactive',
          title: 'Inactive class',
          is_active: false,
        },
      },
      {
        class_definition: {
          ...publicClass,
          uuid: 'other-org',
          title: 'Another organisation class',
          organisation_uuid: 'other-org',
        },
      },
    ])
    .get(
      /^\/api\/v1\/courses\/training-applications\/search$/,
      paged([
        {
          uuid: 'application',
          course_uuid: COURSE,
          applicant_uuid: ORG,
          applicant_type: 'organisation',
          status: 'approved',
        },
        {
          uuid: 'wrong-org',
          course_uuid: 'wrong-course',
          applicant_uuid: 'other-org',
          applicant_type: 'organisation',
          status: 'approved',
        },
      ])
    )
    .get(
      /^\/api\/v1\/courses\/search$/,
      paged([
        {
          uuid: COURSE,
          name: 'Piano – Beginner',
          description: 'Build a strong foundation in piano performance.',
        },
      ])
    )
    .get(/^\/api\/v1\/instructors\/search$/, paged([TRAINERS.antony]))
    .get(
      new RegExp(`^/api/v1/organisations/${ORG}/training-branches$`),
      paged([
        {
          uuid: 'branch',
          organisation_uuid: ORG,
          branch_name: 'Westlands campus',
          active: true,
          address: 'Westlands, Nairobi',
          poc_name: 'Training office',
          poc_email: 'info@example.test',
          poc_telephone: '+254712345678',
        },
      ])
    );
}

test('a student can view and share an organisation profile across themes and screen sizes', async ({
  page,
  context,
  baseURL,
}, testInfo) => {
  if (!baseURL) throw new Error('The application base URL is required.');
  await signIn(
    context,
    { uuid: 'student', name: 'Student', email: 'student@e2e.test', domains: ['student'] },
    baseURL
  );
  const api = profileApi();
  await api.install(page);
  await page.goto(`/full-shared-profile?organisationUuid=${ORG}`);
  await expect(
    page.getByRole('heading', { name: 'Harmony Music Academy', exact: true })
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Piano – Beginner' })).toBeVisible();
  await expect(page.getByText('Training rates are not shared with your account.')).toBeVisible();
  expect(api.callsTo('GET', /\/courses\/search$/)).toHaveLength(1);
  expect(api.callsTo('GET', /\/instructors\/search$/)).toHaveLength(1);
  expect(api.callsTo('GET', /\/courses\/search$/)[0]?.search).not.toContain('wrong-course');

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: testInfo.outputPath('desktop-light.png'), fullPage: true });
  await page.getByRole('tab', { name: 'Classes & schedule' }).click();
  await expect(page.getByRole('heading', { name: 'Piano for beginners' })).toBeVisible();
  await expect(page.getByText('Private staff class')).toHaveCount(0);
  await expect(page.getByText('Inactive class', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Another organisation class')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Instructors', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Antony Trainer' })).toBeVisible();
  await page.getByRole('tab', { name: 'Facilities', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Westlands campus' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'info@example.test' })).toHaveAttribute(
    'href',
    'mailto:info@example.test'
  );
  await page.getByRole('tab', { name: 'Overview', exact: true }).click();
  await page.getByRole('button', { name: 'Share profile', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Organisation profile link' })).toHaveValue(
    `${baseURL}/full-shared-profile?organisationUuid=${ORG}`
  );
  await page.keyboard.press('Escape');

  await page.evaluate(() => {
    document.documentElement.classList.add('dark');
  });
  await page.screenshot({ path: testInfo.outputPath('desktop-dark.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: testInfo.outputPath('mobile-dark.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  );
  expect(api.calls.every(call => call.method === 'GET')).toBe(true);
  expect(api.calls.length).toBeLessThanOrEqual(12);
});

test('the new route defaults to the signed-in organisation', async ({ page, context, baseURL }) => {
  if (!baseURL) throw new Error('The application base URL is required.');
  await signIn(context, ADMIN, baseURL);
  await profileApi().install(page);
  await page.goto('/full-shared-profile');
  await expect(
    page.getByRole('heading', { name: 'Harmony Music Academy', exact: true })
  ).toBeVisible();
});

test('a signed-out viewer is prompted to sign in or register without profile requests', async ({
  page,
}) => {
  const api = new MockApi();
  await api.install(page);
  await page.goto(`/full-shared-profile?organisationUuid=${ORG}`);
  await expect(
    page.getByRole('heading', { name: 'Sign in to view this organisation profile' })
  ).toBeVisible();
  await expect(
    page.getByRole('main').getByRole('button', { name: 'Sign in', exact: true })
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Register', exact: true })).toHaveAttribute(
    'href',
    '/auth/create-account'
  );
  await expect(page.getByRole('heading', { name: 'Organisation profile unavailable' })).toHaveCount(
    0
  );
  expect(api.callsTo('GET', /\/organisations\//)).toHaveLength(0);
  expect(api.calls.some(call => /\{|%7B/i.test(call.path))).toBe(false);
});
