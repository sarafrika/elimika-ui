'use client';

import { cn } from '@/lib/utils';

/** The course builder's steps, in the order the assessment model is configured. */
export const COURSE_BUILDER_STEPS = [
  { key: 'details', title: 'Course Details', description: 'Name, description, duration, prerequisites' },
  { key: 'outcomes', title: 'Course Learning Outcomes', description: 'Define measurable learning outcomes' },
  {
    key: 'competencies',
    title: 'Competencies',
    description: 'Select or create competencies and map outcomes',
  },
  {
    key: 'master-rubric',
    title: 'Course Master Rubric',
    description: 'Configure reusable criteria, scales and descriptors',
  },
  {
    key: 'assessment',
    title: 'Course Assessment Structure',
    description: 'Create components, weights and pass rules',
  },
  { key: 'lessons', title: 'Lessons', description: 'Content, practice activities and learning outcomes' },
  {
    key: 'tasks',
    title: 'Lesson Assessment Tasks',
    description: 'Select component, rubric criteria and task weights',
  },
  {
    key: 'policy',
    title: 'Assessment Policy',
    description: 'Configure mandatory gates, reassessment and verification rules',
    comingSoon: true,
  },
  {
    key: 'preview',
    title: 'Preview & Validate',
    description: 'Simulate learner results and identify configuration errors',
    comingSoon: true,
  },
  { key: 'branding', title: 'Branding', description: 'Thumbnail, banner and intro video' },
  { key: 'pricing', title: 'Pricing', description: 'Fees and revenue shares' },
  {
    key: 'publish',
    title: 'Approve & Publish',
    description: 'Publish an immutable assessment policy version',
  },
] as const;

export type CourseBuilderStepKey = (typeof COURSE_BUILDER_STEPS)[number]['key'];

/**
 * The builder's step menu: a numbered vertical list beside the main menu on wide screens, and a
 * horizontal strip of numbered pills on phones. `lockedReason` says why a step cannot be opened yet.
 */
export function CourseBuilderStepper({
  current,
  onSelect,
  lockedReason,
}: {
  current: CourseBuilderStepKey;
  onSelect: (key: CourseBuilderStepKey) => void;
  lockedReason?: (key: CourseBuilderStepKey) => string | null;
}) {
  const currentIndex = COURSE_BUILDER_STEPS.findIndex(step => step.key === current);
  return (
    <nav aria-label='Course builder steps' className='lg:sticky lg:top-24'>
      <ol className='-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:gap-0 lg:overflow-visible lg:rounded-2xl lg:border lg:p-3 lg:pb-3'>
        {COURSE_BUILDER_STEPS.map((step, index) => {
          const locked = lockedReason?.(step.key) ?? null;
          const isCurrent = step.key === current;
          const isDone = index < currentIndex;
          return (
            <li key={step.key} className='relative shrink-0 lg:shrink'>
              {index < COURSE_BUILDER_STEPS.length - 1 && (
                <span
                  aria-hidden='true'
                  className='bg-border absolute top-11 bottom-0 left-[1.4rem] hidden w-px lg:block'
                />
              )}
              <button
                type='button'
                aria-current={isCurrent ? 'step' : undefined}
                disabled={Boolean(locked)}
                title={locked ?? undefined}
                onClick={() => onSelect(step.key)}
                className={cn(
                  'flex items-center gap-3 rounded-lg text-left transition-colors lg:w-full lg:items-start lg:px-2 lg:py-2.5',
                  'disabled:cursor-not-allowed disabled:opacity-50',
                  isCurrent ? 'lg:bg-primary/5' : 'lg:hover:bg-muted'
                )}
              >
                <span
                  className={cn(
                    'relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-sm font-semibold',
                    isCurrent
                      ? 'bg-primary text-primary-foreground'
                      : isDone
                        ? 'bg-primary/15 text-primary'
                        : 'bg-muted text-muted-foreground'
                  )}
                >
                  {index + 1}
                </span>
                <span className='hidden min-w-0 lg:block'>
                  <span className='text-foreground block text-sm font-semibold'>{step.title}</span>
                  <span className='text-muted-foreground block text-xs leading-snug'>
                    {step.description}
                  </span>
                  {'comingSoon' in step && step.comingSoon && (
                    <span className='text-muted-foreground mt-1 block text-[10px] font-medium tracking-wide uppercase'>
                      Coming next
                    </span>
                  )}
                </span>
                <span className='text-sm font-medium lg:hidden'>{step.title}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
