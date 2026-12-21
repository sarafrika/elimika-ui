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
};

/**
 * A competency staged in the course editor: the creator's own name for it, the outcome it develops
 * (`outcomeKey` is an outcome's `key`, or null until one is chosen) and the rubrics that evidence
 * it. The rubrics across every competency are the course's master rubric.
 */
export type CourseOutcomeCompetencyDraft = {
  key: string;
  uuid?: string;
  outcomeKey: string | null;
  name: string;
  rubrics: { uuid: string; title: string; version?: number; latestUuid?: string | null }[];
  rules: CompetencyRulesDraft;
};

export const competencyEvidenceAggregations = ['weighted', 'mean', 'latest'] as const;
export type CompetencyEvidenceAggregation = (typeof competencyEvidenceAggregations)[number];

/** When a learner has attained the competency, from the evidence its tasks map onto it. */
export type CompetencyRulesDraft = {
  /** Evidence score, in percent, at or above which it is attained. */
  threshold: number;
  /** Distinct tasks that must have graded evidence before it is decided. */
  minimumTasks: number;
  aggregation: CompetencyEvidenceAggregation;
  requiredForCompletion: boolean;
  finalEvidenceRequired: boolean;
  walletEligible: boolean;
};

export const DEFAULT_COMPETENCY_RULES: CompetencyRulesDraft = {
  threshold: 70,
  minimumTasks: 1,
  aggregation: 'weighted',
  requiredForCompletion: true,
  finalEvidenceRequired: false,
  walletEligible: true,
};

/** Outcomes and competencies are staged together; each competency names its outcome by key. */
export type CourseOutcomesDraft = {
  outcomes: CourseOutcomeDraft[];
  competencies: CourseOutcomeCompetencyDraft[];
};

export type CourseSetupDrafts = {
  skills: CourseSkillDraft[] | null;
  prerequisites: CoursePrerequisiteDraft[] | null;
  outcomes: CourseOutcomesDraft | null;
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
