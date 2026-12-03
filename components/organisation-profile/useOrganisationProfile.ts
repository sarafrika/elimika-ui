'use client';

import { queryOptions, useQueries } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useCoursesByIds, useInstructorsByIds } from '@/hooks/use-batched-lookups';
import { STALE_TIMES } from '@/lib/query-client';
import {
  getClassDefinitionsForOrganisationOptions,
  getOrganisationByUuidOptions,
  getTrainingBranchesByOrganisationOptions,
  searchTrainingApplicationsOptions,
} from '@/services/client/@tanstack/react-query.gen';
import { approvedProfileCourses, profileData, publicProfileClasses } from './profile-data';

export const PROFILE_PAGE_SIZE = 8;

export function useOrganisationProfile(
  organisationUuid: string,
  coursePage: number,
  branchPage: number
) {
  const profileQueries = organisationUuid
    ? [
        queryOptions({
          ...getOrganisationByUuidOptions({ path: { uuid: organisationUuid } }),
          enabled: Boolean(organisationUuid),
          staleTime: STALE_TIMES.entity,
          select: response => profileData(response),
        }),
      ]
    : [];
  const [profileQuery] = useQueries({ queries: profileQueries });
  const ready = Boolean(profileQuery?.data);
  const classesQueries =
    organisationUuid && ready
      ? [
          queryOptions({
            ...getClassDefinitionsForOrganisationOptions({ path: { organisationUuid } }),
            enabled: Boolean(organisationUuid && ready),
            staleTime: STALE_TIMES.entity,
            select: response => publicProfileClasses(profileData(response) ?? [], organisationUuid),
          }),
        ]
      : [];
  const [classesQuery] = useQueries({ queries: classesQueries });
  const coursesQueries =
    organisationUuid && ready
      ? [
          queryOptions({
            ...searchTrainingApplicationsOptions({
              query: {
                searchParams: {
                  applicant_uuid_eq: organisationUuid,
                  applicant_type_eq: 'organisation',
                  status_eq: 'approved',
                },
                pageable: { page: coursePage, size: PROFILE_PAGE_SIZE },
              },
            }),
            enabled: Boolean(organisationUuid && ready),
            staleTime: STALE_TIMES.entity,
            select: response => profileData(response),
          }),
        ]
      : [];
  const [coursesQuery] = useQueries({ queries: coursesQueries });
  const branchesQueries =
    organisationUuid && ready
      ? [
          queryOptions({
            ...getTrainingBranchesByOrganisationOptions({
              path: { uuid: organisationUuid },
              query: { pageable: { page: branchPage, size: PROFILE_PAGE_SIZE } },
            }),
            enabled: Boolean(organisationUuid && ready),
            staleTime: STALE_TIMES.reference,
            select: response => profileData(response),
          }),
        ]
      : [];
  const [branchesQuery] = useQueries({ queries: branchesQueries });
  const applications = useMemo(
    () => approvedProfileCourses(coursesQuery?.data?.content ?? [], organisationUuid),
    [coursesQuery?.data, organisationUuid]
  );
  const courseIds = useMemo(
    () => applications.flatMap(item => (item.course_uuid ? [item.course_uuid] : [])),
    [applications]
  );
  const courses = useCoursesByIds(courseIds);
  const classes = useMemo(() => classesQuery?.data ?? [], [classesQuery?.data]);
  const instructorIds = useMemo(
    () => Array.from(new Set(classes.map(item => item.default_instructor_uuid).filter(Boolean))),
    [classes]
  );
  // The directory is paged independently in the view; never query per instructor.
  return {
    profileQuery,
    classesQuery,
    coursesQuery,
    branchesQuery,
    applications,
    classes,
    courses,
    instructorIds,
  };
}

export function useProfileInstructors(instructorIds: string[], page: number) {
  const visibleIds = useMemo(
    () => instructorIds.slice(page * PROFILE_PAGE_SIZE, (page + 1) * PROFILE_PAGE_SIZE),
    [instructorIds, page]
  );
  return { ...useInstructorsByIds(visibleIds), visibleIds };
}
