'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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

type VerificationMode = 'automatic' | 'manual' | 'hybrid';

type Draft = {
  passMark: string;
  decimalPlaces: '0' | '1' | '2';
  minimumAttendance: string;
  mandatoryTaskFailure: NonNullable<CourseAssessmentPolicy['mandatory_task_failure']>;
  maxAttempts: string;
  selectedAttempt: NonNullable<CourseAssessmentPolicy['selected_attempt']>;
  reassessmentCap: string;
  missingRequiredTask: 'hold_incomplete' | 'score_zero';
  optionalTaskWithoutScore: 'leave_out' | 'score_zero';
  mandatoryCriterionFailure: NonNullable<CourseAssessmentPolicy['mandatory_criterion_failure']>;
  latePenalty: string;
  attendanceMethod: 'minutes' | 'sessions';
  lateCredit: string;
  allExcused: 'leave_out' | 'hold_incomplete';
  allowExemption: boolean;
  verificationMode: VerificationMode;
  effectiveFrom: string;
  walletRequiresPass: boolean;
  certificateEnabled: boolean;
  certificateTitle: string;
  certificateStatement: string;
  certificateSignatoryName: string;
  certificateSignatoryRole: string;
  certificateListsCompetencies: boolean;
};

const VERIFICATION_MODES: { id: VerificationMode; name: string; how: string; best: string }[] = [
  {
    id: 'automatic',
    name: 'Automatic',
    how: 'The engine checks scored and approved evidence against the policy, then verifies.',
    best: 'Suits courses where instructors rate practical work with approved rubrics.',
  },
  {
    id: 'manual',
    name: 'Manual',
    how: 'An authorised assessor opens every piece of evidence and confirms attainment.',
    best: 'Suits portfolios and work that needs a full second look.',
  },
  {
    id: 'hybrid',
    name: 'Hybrid',
    how: 'The engine calculates attainment. An authorised assessor or moderator confirms it.',
    best: 'Best for higher-stakes practical qualifications.',
  },
];

const VERIFICATION_DECISION: Record<VerificationMode, string> = {
  automatic: 'Automatic, when the result is published. Evidence that fails a check goes to a person.',
  manual: 'An authorised assessor confirms after opening each piece of evidence.',
  hybrid: 'An authorised assessor or moderator confirms the engine’s decision.',
};

const text = (value: string | null | undefined) => value ?? '';
const number = (value: number | null | undefined, fallback = '') => (value != null ? String(value) : fallback);

const toDraft = (policy: CourseAssessmentPolicy | undefined): Draft => ({
  passMark: number(policy?.pass_mark_percentage),
  decimalPlaces: policy?.decimal_places === 0 ? '0' : policy?.decimal_places === 1 ? '1' : '2',
  minimumAttendance: number(policy?.minimum_attendance_percentage),
  mandatoryTaskFailure: policy?.mandatory_task_failure ?? 'block_completion',
  maxAttempts: number(policy?.max_attempts),
  selectedAttempt: policy?.selected_attempt ?? 'latest',
  reassessmentCap: number(policy?.reassessment_cap_percentage, '100'),
  missingRequiredTask: policy?.missing_required_task === 'score_zero' ? 'score_zero' : 'hold_incomplete',
  optionalTaskWithoutScore: policy?.optional_task_without_score === 'score_zero' ? 'score_zero' : 'leave_out',
  mandatoryCriterionFailure: policy?.mandatory_criterion_failure ?? 'block_completion',
  latePenalty: number(policy?.late_penalty_points, '0'),
  attendanceMethod: policy?.attendance_method === 'minutes' ? 'minutes' : 'sessions',
  lateCredit: number(policy?.late_credit_percentage, '50'),
  allExcused: policy?.all_excused === 'hold_incomplete' ? 'hold_incomplete' : 'leave_out',
  allowExemption: policy?.allow_exemption !== false,
  verificationMode: policy?.verification_mode ?? 'automatic',
  effectiveFrom: policy?.effective_from ? String(policy.effective_from).slice(0, 10) : '',
  walletRequiresPass: Boolean(policy?.wallet_requires_pass),
  certificateEnabled: policy?.certificate_enabled !== false,
  certificateTitle: text(policy?.certificate_title),
  certificateStatement: text(policy?.certificate_statement),
  certificateSignatoryName: text(policy?.certificate_signatory_name),
  certificateSignatoryRole: text(policy?.certificate_signatory_role),
  certificateListsCompetencies: policy?.certificate_lists_competencies !== false,
});

const percent = (value: string) => {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 100 ? parsed : Number.NaN;
};

/**
 * The course's assessment policy, saved as a whole: grading and precision, missing and late work,
 * attendance, exceptions, retakes, verification, the effective date and the certificate wording.
 * It applies to the live course at once; enrolled learners are graded by it on the next recalculation.
 */
export function CourseAssessmentPolicyForm({ courseUuid, courseName }: { courseUuid: string; courseName?: string }) {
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
  const latePenalty = percent(draft.latePenalty);
  const lateCredit = percent(draft.lateCredit);
  const attempts = draft.maxAttempts.trim() === '' ? null : Number(draft.maxAttempts);
  const problem = Number.isNaN(passMark)
    ? 'The pass mark must be between 0 and 100.'
    : Number.isNaN(attendance)
      ? 'The attendance minimum must be between 0 and 100.'
      : Number.isNaN(cap) || cap === null
        ? 'The reassessment cap must be between 0 and 100.'
        : Number.isNaN(latePenalty) || latePenalty === null
          ? 'The late deduction must be between 0 and 100 points.'
          : Number.isNaN(lateCredit) || lateCredit === null
            ? 'The late credit must be between 0 and 100.'
            : attempts !== null && (!Number.isInteger(attempts) || attempts < 1 || attempts > 20)
              ? 'Attempts must be a whole number from 1 to 20.'
              : draft.certificateEnabled && draft.certificateTitle.length > 70
                ? 'The certificate title must be at most 70 characters.'
                : draft.certificateEnabled && draft.certificateStatement.length > 160
                  ? 'The certificate wording must be at most 160 characters.'
                  : null;
  const patch = (change: Partial<Draft>) => setDraft(current => (current ? { ...current, ...change } : current));

  const submit = async () => {
    if (problem) return;
    try {
      const response = await save.mutateAsync({
        path: { courseUuid },
        body: {
          pass_mark_percentage: passMark ?? undefined,
          decimal_places: Number(draft.decimalPlaces),
          minimum_attendance_percentage: attendance ?? undefined,
          mandatory_task_failure: draft.mandatoryTaskFailure,
          max_attempts: attempts ?? undefined,
          selected_attempt: draft.selectedAttempt,
          reassessment_cap_percentage: cap ?? 100,
          missing_required_task: draft.missingRequiredTask,
          optional_task_without_score: draft.optionalTaskWithoutScore,
          mandatory_criterion_failure: draft.mandatoryCriterionFailure,
          late_penalty_points: latePenalty ?? 0,
          attendance_method: draft.attendanceMethod,
          late_credit_percentage: lateCredit ?? 50,
          all_excused: draft.allExcused,
          allow_exemption: draft.allowExemption,
          verification_mode: draft.verificationMode,
          // The API takes an ISO date; the generated type says Date but the wire format is the string.
          effective_from: draft.effectiveFrom ? (draft.effectiveFrom as unknown as Date) : undefined,
          wallet_requires_pass: draft.walletRequiresPass,
          certificate_enabled: draft.certificateEnabled,
          certificate_title: draft.certificateTitle || undefined,
          certificate_statement: draft.certificateStatement || undefined,
          certificate_signatory_name: draft.certificateSignatoryName || undefined,
          certificate_signatory_role: draft.certificateSignatoryRole || undefined,
          certificate_lists_competencies: draft.certificateListsCompetencies,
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

  const field = (id: string, label: string, value: string, change: (value: string) => void, extra: { placeholder?: string; min?: number; max?: number; step?: number; help?: string } = {}) => (
    <div className='space-y-1.5'>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type='number'
        min={extra.min ?? 0}
        max={extra.max ?? 100}
        step={extra.step ?? 1}
        placeholder={extra.placeholder}
        value={value}
        onChange={event => change(event.target.value)}
      />
      {extra.help && <p className='text-muted-foreground text-xs'>{extra.help}</p>}
    </div>
  );

  return (
    <div className='space-y-6'>
      <p className='rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-100'>
        Changes here apply to the live course at once; the next grade recalculation uses them.
      </p>

      <section className='space-y-3'>
        <div>
          <h3 className='text-sm font-semibold'>Grading</h3>
          <p className='text-muted-foreground text-sm'>What counts as a pass and how missing and late work is handled.</p>
        </div>
        <div className='grid gap-3 sm:grid-cols-3'>
          {field('policy-pass-mark', 'Course pass mark (%)', draft.passMark, value => patch({ passMark: value }), {
            placeholder: 'Any graded result passes',
          })}
          <div className='space-y-1.5'>
            <Label>Decimal places in scores</Label>
            <Select value={draft.decimalPlaces} onValueChange={value => patch({ decimalPlaces: value as Draft['decimalPlaces'] })}>
              <SelectTrigger aria-label='Decimal places'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='0'>0 (whole numbers)</SelectItem>
                <SelectItem value='1'>1</SelectItem>
                <SelectItem value='2'>2</SelectItem>
              </SelectContent>
            </Select>
            <p className='text-muted-foreground text-xs'>The course score is rounded to this many places.</p>
          </div>
          {field('policy-late-penalty', 'Late submission deduction (points)', draft.latePenalty, value => patch({ latePenalty: value }), {
            help: 'Taken off a task submitted after its due date. 0 for none.',
          })}
        </div>
        <div className='grid gap-3 sm:grid-cols-3'>
          <div className='space-y-1.5'>
            <Label>Missing required task</Label>
            <Select
              value={draft.missingRequiredTask}
              onValueChange={value => patch({ missingRequiredTask: value as Draft['missingRequiredTask'] })}
            >
              <SelectTrigger aria-label='Missing required task rule'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='hold_incomplete'>Hold the result as incomplete</SelectItem>
                <SelectItem value='score_zero'>Score zero, unless must-pass</SelectItem>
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
                <SelectItem value='score_zero'>Score zero</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className='space-y-1.5'>
            <Label>Failing a mandatory criterion</Label>
            <Select
              value={draft.mandatoryCriterionFailure}
              onValueChange={value => patch({ mandatoryCriterionFailure: value as Draft['mandatoryCriterionFailure'] })}
            >
              <SelectTrigger aria-label='Criterion minimum failure rule'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='block_completion'>Holds course completion</SelectItem>
                <SelectItem value='zero_task'>Scores that task zero, unless must-pass</SelectItem>
              </SelectContent>
            </Select>
            <p className='text-muted-foreground text-xs'>Minimums are set per criterion on the master rubric or in a task&apos;s Grading panel.</p>
          </div>
        </div>
        <p className='text-muted-foreground text-xs'>
          A component may override the missing and optional rules in the Assessment structure step. A must-pass task is never counted as zero.
        </p>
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
          <h3 className='text-sm font-semibold'>Attendance</h3>
          <p className='text-muted-foreground text-sm'>How sessions turn into a score, read from the attendance component.</p>
        </div>
        <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
          {field('policy-attendance', 'Minimum attendance (%)', draft.minimumAttendance, value => patch({ minimumAttendance: value }), {
            placeholder: 'No attendance gate',
            help: 'A learner below it fails the course whatever the grade.',
          })}
          <div className='space-y-1.5'>
            <Label>Attendance is measured by</Label>
            <Select value={draft.attendanceMethod} onValueChange={value => patch({ attendanceMethod: value as Draft['attendanceMethod'] })}>
              <SelectTrigger aria-label='Attendance method'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='sessions'>Sessions, all equal</SelectItem>
                <SelectItem value='minutes'>Minutes attended</SelectItem>
              </SelectContent>
            </Select>
            <p className='text-muted-foreground text-xs'>By minutes, a longer session weighs more.</p>
          </div>
          {field('policy-late-credit', 'Default credit when late (%)', draft.lateCredit, value => patch({ lateCredit: value }), {
            help: 'Actual minutes replace this when the instructor records them.',
          })}
          <div className='space-y-1.5'>
            <Label>Excused from every session</Label>
            <Select value={draft.allExcused} onValueChange={value => patch({ allExcused: value as Draft['allExcused'] })}>
              <SelectTrigger aria-label='Excused from every session rule'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='leave_out'>Leave attendance out</SelectItem>
                <SelectItem value='hold_incomplete'>Hold as incomplete</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </section>

      <section className='space-y-3'>
        <h3 className='text-sm font-semibold'>Exceptions</h3>
        <label className='flex items-center gap-2 text-sm'>
          <Checkbox
            checked={draft.allowExemption}
            aria-label='Moderators may exempt a learner from a task that is not a must-pass task'
            onCheckedChange={checked => patch({ allowExemption: checked === true })}
          />
          Moderators may exempt a learner from a task that is not a must-pass task
        </label>
        <p className='text-muted-foreground text-xs'>A component can refuse exemptions in the Assessment structure step.</p>
      </section>

      <section className='space-y-3'>
        <div>
          <h3 className='text-sm font-semibold'>Retakes</h3>
          <p className='text-muted-foreground text-sm'>
            Every recorded grade on a task is an attempt, the first included; a regrade is a reassessment.
          </p>
        </div>
        <div className='grid gap-3 sm:grid-cols-3'>
          {field('policy-attempts', 'Attempts allowed, including the first', draft.maxAttempts, value => patch({ maxAttempts: value }), {
            placeholder: 'Unlimited',
            min: 1,
            max: 20,
          })}
          <div className='space-y-1.5'>
            <Label>Which attempt counts</Label>
            <Select value={draft.selectedAttempt} onValueChange={value => patch({ selectedAttempt: value as Draft['selectedAttempt'] })}>
              <SelectTrigger aria-label='Attempt that stands'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='latest'>The latest approved</SelectItem>
                <SelectItem value='best'>The best approved</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {field('policy-cap', 'Highest score on a retake (%)', draft.reassessmentCap, value => patch({ reassessmentCap: value }), {
            help: '100 means no cap.',
          })}
        </div>
      </section>

      <section className='space-y-3'>
        <div>
          <h3 className='text-sm font-semibold'>Verification and credentials</h3>
          <p className='text-muted-foreground text-sm'>
            How an attained competency becomes a verified one. This never changes a grade or an attainment.
          </p>
        </div>
        <div className='grid gap-2 sm:grid-cols-3' role='group' aria-label='Competency verification'>
          {VERIFICATION_MODES.map(mode => (
            <button
              key={mode.id}
              type='button'
              aria-pressed={draft.verificationMode === mode.id}
              onClick={() => patch({ verificationMode: mode.id })}
              className={`rounded-md border px-3 py-2 text-left text-sm transition ${
                draft.verificationMode === mode.id ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-muted'
              }`}
            >
              <span className='block font-medium'>{mode.name}</span>
              <span className='text-muted-foreground block text-xs'>{mode.how}</span>
              <span className='text-muted-foreground mt-1 block text-xs italic'>{mode.best}</span>
            </button>
          ))}
        </div>
        <details className='rounded-md border px-3 py-2 text-sm'>
          <summary className='cursor-pointer'>See the verification lifecycle</summary>
          <ol className='mt-2 list-decimal space-y-1 pl-5 text-xs'>
            <li>
              <b>Evidence collected.</b> Quiz results, practical scores, assessed performances.
            </li>
            <li>
              <b>Evidence validated.</b> Correct learner, authorised assessor, approved result, valid source.
            </li>
            <li>
              <b>Competency calculated.</b> Threshold, evidence count, final evidence and mandatory gates.
            </li>
            <li>
              <b>Requirements met or unmet.</b> Attained, or incomplete and not attained.
            </li>
            <li>
              <b>Verification decision.</b> {VERIFICATION_DECISION[draft.verificationMode]}
            </li>
            <li>
              <b>Verified competency.</b> Eligible for the skills wallet{draft.walletRequiresPass ? ', once the course is passed' : ''}.
            </li>
          </ol>
        </details>
        <div className='grid gap-3 sm:grid-cols-2'>
          <div className='space-y-1.5'>
            <Label htmlFor='policy-effective'>Policy starts on</Label>
            <Input id='policy-effective' type='date' value={draft.effectiveFrom} onChange={event => patch({ effectiveFrom: event.target.value })} />
            <p className='text-muted-foreground text-xs'>Leave empty to apply at once.</p>
          </div>
          <label className='flex items-center gap-2 self-end pb-5 text-sm'>
            <Checkbox
              checked={draft.walletRequiresPass}
              aria-label='Credentials need a course pass'
              onCheckedChange={checked => patch({ walletRequiresPass: checked === true })}
            />
            Credentials need a course pass
          </label>
        </div>
      </section>

      <section className='space-y-3'>
        <div>
          <h3 className='text-sm font-semibold'>Completion certificate</h3>
          <p className='text-muted-foreground text-sm'>Issued when a passing result is published.</p>
        </div>
        <label className='flex items-center gap-2 text-sm'>
          <Checkbox
            checked={draft.certificateEnabled}
            aria-label='Give a certificate to learners who complete this course'
            onCheckedChange={checked => patch({ certificateEnabled: checked === true })}
          />
          Give a certificate to learners who complete this course
        </label>
        {draft.certificateEnabled ? (
          <div className='grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]'>
            <div className='grid gap-3 sm:grid-cols-2'>
              <div className='space-y-1.5'>
                <Label htmlFor='cert-title'>Certificate title</Label>
                <Input id='cert-title' maxLength={70} value={draft.certificateTitle} onChange={event => patch({ certificateTitle: event.target.value })} />
              </div>
              <div className='space-y-1.5'>
                <Label htmlFor='cert-statement'>Wording</Label>
                <Input id='cert-statement' maxLength={160} value={draft.certificateStatement} onChange={event => patch({ certificateStatement: event.target.value })} />
                <p className='text-muted-foreground text-xs'>Comes after the learner&apos;s name.</p>
              </div>
              <div className='space-y-1.5'>
                <Label htmlFor='cert-sign'>Signed by</Label>
                <Input
                  id='cert-sign'
                  maxLength={70}
                  placeholder='Leave empty to sign by hand'
                  value={draft.certificateSignatoryName}
                  onChange={event => patch({ certificateSignatoryName: event.target.value })}
                />
              </div>
              <div className='space-y-1.5'>
                <Label htmlFor='cert-role'>Role of the signatory</Label>
                <Input id='cert-role' maxLength={70} value={draft.certificateSignatoryRole} onChange={event => patch({ certificateSignatoryRole: event.target.value })} />
              </div>
              <label className='flex items-center gap-2 text-sm sm:col-span-2'>
                <Checkbox
                  checked={draft.certificateListsCompetencies}
                  aria-label='List the skills the learner has shown'
                  onCheckedChange={checked => patch({ certificateListsCompetencies: checked === true })}
                />
                List the skills the learner has shown
              </label>
            </div>
            <div className='rounded-md border bg-muted/30 p-4 text-center text-sm' aria-label='Certificate preview'>
              <p className='text-muted-foreground text-xs uppercase tracking-wide'>{draft.certificateTitle || 'Certificate of completion'}</p>
              <p className='mt-3 text-lg font-semibold'>Learner’s name</p>
              <p className='text-muted-foreground mt-1 text-xs'>{draft.certificateStatement || 'has successfully completed the course'}</p>
              <p className='mt-2 font-medium'>{courseName || 'This course'}</p>
              {draft.certificateListsCompetencies && <p className='text-muted-foreground mt-2 text-xs'>Skills shown are listed here.</p>}
              <p className='mt-4 text-xs'>
                {draft.certificateSignatoryName || 'Signed by hand'}
                {draft.certificateSignatoryRole ? ` · ${draft.certificateSignatoryRole}` : ''}
              </p>
            </div>
          </div>
        ) : (
          <p className='text-muted-foreground text-xs'>Learners still get their result and skills, but no certificate.</p>
        )}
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
