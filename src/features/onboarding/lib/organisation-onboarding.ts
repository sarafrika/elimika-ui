import type { Organisation } from '@/services/client/types.gen';

export const ORGANISATION_CATEGORIES = [
  'School / Training institution',
  'College / University',
  'Company / Employer',
  'Foundation / NGO',
  'Government agency',
] as const;

export const ORGANISATION_CAPABILITIES = [
  {
    id: 'train',
    apiValue: 'TRAIN',
    code: 'TR',
    title: 'Offer training',
    description: 'Courses, schedules and students',
  },
  {
    id: 'publish',
    apiValue: 'PUBLISH',
    code: 'CR',
    title: 'Publish courses',
    description: 'Create and license content',
  },
  {
    id: 'fund',
    apiValue: 'FUND',
    code: 'FU',
    title: 'Sponsor learning',
    description: 'Fund students and programmes',
  },
  {
    id: 'hire',
    apiValue: 'HIRE',
    code: 'HR',
    title: 'Hire & recruit',
    description: 'Recruit instructors and talent',
  },
] as const;

export const ORGANISATION_TYPE_BY_CATEGORY = {
  'School / Training institution': 'SCHOOL_OR_TRAINING_INSTITUTION',
  'College / University': 'COLLEGE_OR_UNIVERSITY',
  'Company / Employer': 'COMPANY_OR_EMPLOYER',
  'Foundation / NGO': 'FOUNDATION_OR_NGO',
  'Government agency': 'GOVERNMENT_AGENCY',
} as const satisfies Record<
  (typeof ORGANISATION_CATEGORIES)[number],
  NonNullable<Organisation['organisation_type']>
>;

export function organisationApiChoices(data: { category: string; capabilities: string[] }) {
  const category = ORGANISATION_CATEGORIES.find(item => item === data.category);
  return {
    organisation_type: category ? ORGANISATION_TYPE_BY_CATEGORY[category] : undefined,
    capabilities: ORGANISATION_CAPABILITIES.filter(item => data.capabilities.includes(item.id)).map(
      item => item.apiValue
    ),
  };
}

const SUMMARY_MARKER = '\n\nOrganisation onboarding\n';

/** Read old description-based applications, then prefer the structured API fields. */
export function restoreOrganisationReviewDetails(values: Record<string, unknown>) {
  let restored = { ...values };
  if (typeof values.description === 'string') {
    const index = values.description.lastIndexOf(SUMMARY_MARKER);
    if (index >= 0) {
      const lines = values.description.slice(index + SUMMARY_MARKER.length).split('\n');
      const [categoryLine, capabilitiesLine, representativeLine] = lines;
      if (
        lines.length === 3 &&
        categoryLine?.startsWith('Category: ') &&
        capabilitiesLine?.startsWith('Capabilities: ') &&
        representativeLine?.startsWith('Authorised representative: ')
      ) {
        const titles = capabilitiesLine.slice('Capabilities: '.length).split(', ');
        restored = {
          ...restored,
          description: values.description.slice(0, index),
          category: categoryLine.slice('Category: '.length),
          capabilities: ORGANISATION_CAPABILITIES.filter(item => titles.includes(item.title)).map(
            item => item.id
          ),
          is_representative: representativeLine === 'Authorised representative: Confirmed',
        };
      }
    }
  }
  const category = ORGANISATION_CATEGORIES.find(
    item => ORGANISATION_TYPE_BY_CATEGORY[item] === values.organisation_type
  );
  if (category) restored.category = category;
  if (Array.isArray(values.capabilities)) {
    const capabilities = values.capabilities;
    restored.capabilities = ORGANISATION_CAPABILITIES.filter(
      item => capabilities.includes(item.apiValue) || capabilities.includes(item.id)
    ).map(item => item.id);
  }
  return restored;
}
