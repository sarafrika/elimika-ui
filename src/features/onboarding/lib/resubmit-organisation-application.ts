import { submitDomainOnboarding } from '@/services/client';
import { organisationApplicantError } from '@/lib/organisation-review-errors';
import { requireApiSuccess } from './user-onboarding';

export async function resubmitOrganisationApplication() {
  const { data, error, response } = await submitDomainOnboarding({
    path: { domain: 'organisation_user' },
  });
  const status = response?.status ?? 0;
  if (error) throw organisationApplicantError(error, status);
  if (!data) throw organisationApplicantError(data, status);
  return requireApiSuccess(data);
}
