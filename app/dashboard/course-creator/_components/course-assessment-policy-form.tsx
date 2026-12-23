'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import Spinner from '@/components/ui/spinner';
import { getErrorMessage } from '@/lib/error-utils';
import { STALE_TIMES } from '@/lib/query-client';
import {
  getCourseAssessmentPolicyOptions,
  getCourseAssessmentPolicyQueryKey,
  replaceCourseAssessmentPolicyMutation,
} from '@/services/client/@tanstack/react-query.gen';
import type { CourseAssessmentPolicy } from '@/services/client/types.gen';

type Draft = {
  passMark: string;
  minimumAttendance: string;
  mandatoryTaskFailure: NonNullable<CourseAssessmentPolicy['mandatory_task_failure']>;
  maxAttempts: string;
  selectedAttempt: NonNullable<CourseAssessmentPolicy['selected_attempt']>;
  reassessmentCap: string;
  missingRequiredTask: 'hold_incomplete' | 'score_zero';
  optionalTaskWithoutScore: 'leave_out' | 'score_zero';
  mandatoryCriterionFailure: NonNullable<CourseAssessmentPolicy['mandatory_criterion_failure']>;
};

const toDraft = (policy: CourseAssessmentPolicy | undefined): Draft => ({
  passMark: policy?.pass_mark_percentage != null ? String(policy.pass_mark_percentage) : '',
  minimumAttendance:
    policy?.minimum_attendance_percentage != null ? String(policy.minimum_attendance_percentage) : '',
  mandatoryTaskFailure: policy?.mandatory_task_failure ?? 'block_completion',
  maxAttempts: policy?.max_attempts != null ? String(policy.max_attempts) : '',
  selectedAttempt: policy?.selected_attempt ?? 'latest',
  reassessmentCap: policy?.reassessment_cap_percentage != null ? String(policy.reassessment_cap_percentage) : '100',
  missingRequiredTask: policy?.missing_required_task === 'score_zero' ? 'score_zero' : 'hold_incomplete',
  optionalTaskWithoutScore: policy?.optional_task_without_score === 'score_zero' ? 'score_zero' : 'leave_out',
  mandatoryCriterionFailure: policy?.mandatory_criterion_failure ?? 'block_completion',
});

const percent = (value: string) => {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 100 ? parsed : Number.NaN;
};

/**
 * The course's assessment policy: the pass mark, the attendance gate, what a must-pass task below
 * its pass mark does, and the reassessment rules. Saved as a whole; applies to the live course at once.
 */
export function CourseAssessmentPolicyForm({ courseUuid }: { courseUuid: string }) {
  const client = useQueryClient();
  const query = useQuery({
    ...getCourseAssessmentPolicyOptions({ path: { courseUuid } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
  });
  const save = useMutation(replaceCourseAssessmentPolicyMutation());
  const [draft, setDraft] = useState<Draft | null>(null);
  const saved = query.data?.data;
  useEffect(() => {
    if (saved) setDraft(toDraft(saved));
  }, [saved]);

  if (!courseUuid) return null;
  if (query.isLoading || !draft) return <Skeleton className='h-48 w-full' />;
  if (query.isError || query.data?.error || query.data?.success === false) {
    return <p className='text-destructive text-sm'>{getErrorMessage(query.error ?? query.data, 'Could not load the assessment policy.')}</p>;
  }

  const passMark = percent(draft.passMark);
  const attendance = percent(draft.minimumAttendance);
  const cap = percent(draft.reassessmentCap);
  const attempts = draft.maxAttempts.trim() === '' ? null : Number(draft.maxAttempts);
  const problem = Number.isNaN(passMark)
    ? 'The pass mark must be between 0 and 100.'
    : Number.isNaN(attendance)
      ? 'The attendance minimum must be between 0 and 100.'
      : Number.isNaN(cap) || cap === null
        ? 'The reassessment cap must be between 0 and 100.'
        : attempts !== null && (!Number.isInteger(attempts) || attempts < 1 || attempts > 20)
          ? 'Attempts must be a whole number from 1 to 20.'
          : null;
  const patch = (change: Partial<Draft>) => setDraft(current => (current ? { ...current, ...change } : current));

  const submit = async () => {
    if (problem) return;
    try {
      const response = await save.mutateAsync({
        path: { courseUuid },
        body: {
          pass_mark_percentage: passMark ?? undefined,
          minimum_attendance_percentage: attendance ?? undefined,
          mandatory_task_failure: draft.mandatoryTaskFailure,
          max_attempts: attempts ?? undefined,
          selected_attempt: draft.selectedAttempt,
          reassessment_cap_percentage: cap ?? 100,
          missing_required_task: draft.missingRequiredTask,
          optional_task_without_score: draft.optionalTaskWithoutScore,
          mandatory_criterion_failure: draft.mandatoryCriterionFailure,
        },
      });
      if (response.error || response.success === false) {
        throw new Error(getErrorMessage(response, 'Could not save the assessment policy.'));
      }
      toast.success('Assessment policy saved.');
      await client.invalidateQueries({ queryKey: getCourseAssessmentPolicyQueryKey({ path: { courseUuid } }) });
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not save the assessment policy.'));
    }
  };

  return (
    <div className='space-y-6'>
      <section className='space-y-3'>
        <div>
          <h3 className='text-sm font-semibold'>Passing the course</h3>
          <p className='text-muted-foreground text-sm'>
            The final grade is the weighted average of the components. Grade bands below label it.
          </p>
        </div>
        <div className='grid gap-3 sm:grid-cols-2'>
          <div className='space-y-1.5'>
            <Label htmlFor='policy-pass-mark'>Course pass mark (%)</Label>
            <Input
              id='policy-pass-mark'
              type='number'
              min={0}
              max={100}
              step={1}
              placeholder='Any graded result passes'
              value={draft.passMark}
              onChange={event => patch({ passMark: event.target.value })}
            />
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='policy-attendance'>Minimum attendance (%)</Label>
            <Input
              id='policy-attendance'
              type='number'
              min={0}
              max={100}
              step={1}
              placeholder='No attendance gate'
              value={draft.minimumAttendance}
              onChange={event => patch({ minimumAttendance: event.target.value })}
            />
            <p className='text-muted-foreground text-xs'>
              Read from the attendance component; a learner below it fails the course whatever the grade.
            </p>
          </div>
        </div>
      </section>

      <section className='space-y-3'>
        <div>
          <h3 className='text-sm font-semibold'>Must-pass tasks</h3>
          <p className='text-muted-foreground text-sm'>
            A task marked &quot;must pass&quot; in its Grading panel is held to its own pass mark, or the course&apos;s.
          </p>
        </div>
        <div className='space-y-1.5 sm:max-w-sm'>
          <Label>When a must-pass task is below its pass mark</Label>
          <Select
            value={draft.mandatoryTaskFailure}
            onValueChange={value => patch({ mandatoryTaskFailure: value as Draft['mandatoryTaskFailure'] })}
          >
            <SelectTrigger aria-label='Must-pass task failure rule'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value='block_completion'>Block the course result (learner fails)</SelectItem>
              <SelectItem value='zero_task'>Count the task as zero and let the grade decide</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </section>

      <section className='space-y-3'>
        <div>
          <h3 className='text-sm font-semibold'>Missing work and criterion minimums</h3>
          <p className='text-muted-foreground text-sm'>
            A component may override the first two in the Assessment structure step. A must-pass task is never counted as zero.
          </p>
        </div>
        <div className='grid gap-3 sm:grid-cols-3'>
          <div className='space-y-1.5'>
            <Label>Required task with no score</Label>
            <Select
              value={draft.missingRequiredTask}
              onValueChange={value => patch({ missingRequiredTask: value as Draft['missingRequiredTask'] })}
            >
              <SelectTrigger aria-label='Missing required task rule'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='hold_incomplete'>Hold the result as incomplete</SelectItem>
                <SelectItem value='score_zero'>Count it as zero</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className='space-y-1.5'>
            <Label>Optional task with no score</Label>
            <Select
              value={draft.optionalTaskWithoutScore}
              onValueChange={value => patch({ optionalTaskWithoutScore: value as Draft['optionalTaskWithoutScore'] })}
            >
              <SelectTrigger aria-label='Optional task without score rule'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='leave_out'>Leave it out of the total</SelectItem>
                <SelectItem value='score_zero'>Count it as zero</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className='space-y-1.5'>
            <Label>Rating below a criterion minimum</Label>
            <Select
              value={draft.mandatoryCriterionFailure}
              onValueChange={value => patch({ mandatoryCriterionFailure: value as Draft['mandatoryCriterionFailure'] })}
            >
              <SelectTrigger aria-label='Criterion minimum failure rule'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='block_completion'>Block the course result (learner fails)</SelectItem>
                <SelectItem value='zero_task'>Count the task as zero and let the grade decide</SelectItem>
              </SelectContent>
            </Select>
            <p className='text-muted-foreground text-xs'>Minimums are set per criterion in a task&apos;s Grading panel, or on the master rubric.</p>
          </div>
        </div>
      </section>

      <section className='space-y-3'>
        <div>
          <h3 className='text-sm font-semibold'>Reassessment</h3>
          <p className='text-muted-foreground text-sm'>
            Every recorded grade on a task is an attempt, the first included; a regrade is a reassessment.
          </p>
        </div>
        <div className='grid gap-3 sm:grid-cols-3'>
          <div className='space-y-1.5'>
            <Label htmlFor='policy-attempts'>Maximum attempts</Label>
            <Input
              id='policy-attempts'
              type='number'
              min={1}
              max={20}
              step={1}
              placeholder='Unlimited'
              value={draft.maxAttempts}
              onChange={event => patch({ maxAttempts: event.target.value })}
            />
          </div>
          <div className='space-y-1.5'>
            <Label>Attempt that stands</Label>
            <Select
              value={draft.selectedAttempt}
              onValueChange={value => patch({ selectedAttempt: value as Draft['selectedAttempt'] })}
            >
              <SelectTrigger aria-label='Attempt that stands'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='latest'>Latest attempt</SelectItem>
                <SelectItem value='best'>Best attempt</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='policy-cap'>Reassessment cap (%)</Label>
            <Input
              id='policy-cap'
              type='number'
              min={0}
              max={100}
              step={1}
              value={draft.reassessmentCap}
              onChange={event => patch({ reassessmentCap: event.target.value })}
            />
            <p className='text-muted-foreground text-xs'>100 means no cap.</p>
          </div>
        </div>
      </section>

      <div className='flex flex-wrap items-center justify-end gap-2'>
        {problem && <p className='text-destructive text-xs'>{problem}</p>}
        {!saved?.saved && !problem && (
          <p className='text-muted-foreground text-xs'>Defaults shown; nothing is enforced beyond the pass mark until saved.</p>
        )}
        <Button type='button' disabled={save.isPending || Boolean(problem)} onClick={() => void submit()}>
          {save.isPending ? <Spinner /> : null}
          Save policy
        </Button>
      </div>
    </div>
  );
}
