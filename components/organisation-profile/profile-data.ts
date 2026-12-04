import type { ClassDefinitionResponse, CourseTrainingApplication } from '@/services/client';

export function profileData<T>(response: { data?: T; error?: unknown; success?: boolean }) {
  if (response.error || response.success === false) {
    throw new Error('Profile information is unavailable.');
  }
  return response.data;
}

// Staff can receive private classes from the same endpoint. A shared profile
// always has the same public scope, including when its owner previews it.
export function publicProfileClasses(rows: ClassDefinitionResponse[], organisationUuid: string) {
  return rows.flatMap(({ class_definition: item }) =>
    item?.uuid &&
    item.organisation_uuid === organisationUuid &&
    item.class_visibility === 'PUBLIC' &&
    item.is_active === true
      ? [item]
      : []
  );
}

export function approvedProfileCourses(
  rows: CourseTrainingApplication[],
  organisationUuid: string
) {
  return Array.from(
    new Map(
      rows.flatMap(item =>
        item.course_uuid &&
        item.applicant_uuid === organisationUuid &&
        item.applicant_type === 'organisation' &&
        item.status === 'approved'
          ? [[item.course_uuid, item] as const]
          : []
      )
    ).values()
  );
}
