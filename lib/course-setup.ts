import type { ApiResponseCourse, Course, CourseSkill } from '@/services/client/types.gen';
import { getErrorMessage } from './error-utils';

export type CourseSkillDraft = {
  skillUuid: string;
  name: string;
  level: CourseSkill['level'];
  weight: number;
  active: boolean;
};

/** How a learner qualifies for a course (`prerequisite_type` on the course). */
export const coursePrerequisiteTypes = ['NONE', 'INSTRUCTOR_PERMISSION', 'COURSES'] as const;
export type CoursePrerequisiteType = (typeof coursePrerequisiteTypes)[number];

export type CoursePrerequisiteDraft = {
  courseUuid: string;
  name: string;
  isMandatory: boolean;
};

/** A learning outcome staged in the course editor; `uuid` is set once it has been saved. */
export type CourseOutcomeDraft = {
  key: string;
  uuid?: string;
  description: string;
  skill: { uuid: string; name: string } | null;
  rubrics: { uuid: string; title: string }[];
};

export type CourseSetupDrafts = {
  skills: CourseSkillDraft[] | null;
  prerequisites: CoursePrerequisiteDraft[] | null;
  outcomes: CourseOutcomeDraft[] | null;
};

export const emptyCourseSetupDrafts = (): CourseSetupDrafts => ({
  skills: null,
  prerequisites: null,
  outcomes: null,
});

export type CourseSetupSectionRef = {
  savePending: (courseUuid: string) => Promise<void>;
  /** A message when the section's staged changes cannot be saved yet; checked before the course saves. */
  validate?: () => string | null;
};

export function getCreatedCourse(response: Course | ApiResponseCourse): Course {
  if (('error' in response && response.error) || ('success' in response && response.success === false)) {
    throw new Error(getErrorMessage(response, 'Could not create the course.'), { cause: response });
  }
  const course = 'data' in response ? response.data : response;
  if (!course || !('name' in course) || !course.uuid) {
    throw new Error('The course was created without a course UUID. Please try again.');
  }
  return course;
}
