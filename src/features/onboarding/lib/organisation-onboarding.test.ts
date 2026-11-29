import assert from 'node:assert/strict';
import test from 'node:test';
import {
  organisationApiChoices,
  restoreOrganisationReviewDetails,
} from './organisation-onboarding';
import {
  buildOrganisationRegistrationPayload,
  organisationRegistrationSchema,
} from '@/src/features/organisation/forms/shared/organisation-profile';

const legacyDescription =
  'Community training.\n\nOrganisation onboarding\nCategory: School / Training institution\nCapabilities: Offer training, Sponsor learning\nAuthorised representative: Confirmed';

test('organisation registration sends structured category and capability fields without rewriting the description', () => {
  const values = organisationRegistrationSchema.parse({
    name: 'Academy',
    category: 'School / Training institution',
    capabilities: ['train', 'fund'],
    description: 'Community training.',
    is_representative: true,
  });
  const payload = buildOrganisationRegistrationPayload(values);
  assert.equal(payload.description, 'Community training.');
  assert.equal(payload.organisation_type, 'SCHOOL_OR_TRAINING_INSTITUTION');
  assert.deepEqual(payload.capabilities, ['TRAIN', 'FUND']);
  assert.equal('category' in payload, false);
});

test('all organisation categories and capabilities map to API values and an empty set can be saved', () => {
  for (const [category, expected] of [
    ['School / Training institution', 'SCHOOL_OR_TRAINING_INSTITUTION'],
    ['College / University', 'COLLEGE_OR_UNIVERSITY'],
    ['Company / Employer', 'COMPANY_OR_EMPLOYER'],
    ['Foundation / NGO', 'FOUNDATION_OR_NGO'],
    ['Government agency', 'GOVERNMENT_AGENCY'],
  ] as const)
    assert.equal(
      organisationApiChoices({ category, capabilities: [] }).organisation_type,
      expected
    );
  assert.deepEqual(
    organisationApiChoices({ category: 'Company / Employer', capabilities: ['hire', 'publish'] })
      .capabilities,
    ['PUBLISH', 'HIRE']
  );
  assert.deepEqual(
    organisationApiChoices({ category: 'Foundation / NGO', capabilities: [] }).capabilities,
    []
  );
});

test('saved API fields preselect onboarding choices and override legacy description metadata', () => {
  const restored = restoreOrganisationReviewDetails({
    description: legacyDescription,
    organisation_type: 'COMPANY_OR_EMPLOYER',
    capabilities: ['HIRE', 'PUBLISH'],
  });
  assert.equal(restored.category, 'Company / Employer');
  assert.deepEqual(restored.capabilities, ['publish', 'hire']);
  assert.equal(restored.description, 'Community training.');
  assert.deepEqual(
    restoreOrganisationReviewDetails({ description: legacyDescription, capabilities: [] })
      .capabilities,
    []
  );
});

test('legacy applications still reopen and ordinary descriptions stay intact', () => {
  const restored = restoreOrganisationReviewDetails({
    name: 'Academy',
    description: legacyDescription,
  });
  assert.equal(restored.category, 'School / Training institution');
  assert.deepEqual(restored.capabilities, ['train', 'fund']);
  assert.equal(restored.is_representative, true);
  for (const description of [
    undefined,
    'Existing description',
    'Description\n\nOrganisation onboarding\nCategory: unfinished',
  ]) {
    const values = { name: 'Academy', description };
    assert.deepEqual(restoreOrganisationReviewDetails(values), values);
  }
});
