'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, CircleAlert, Info, Send } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import Spinner from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { getErrorMessage } from '@/lib/error-utils';
import { STALE_TIMES } from '@/lib/query-client';
import {
  getCourseByUuidQueryKey,
  getCourseEditChangesOptions,
  getCourseSubmissionOptions,
  getCourseSubmissionQueryKey,
  submitCourseForReviewMutation,
} from '@/services/client/@tanstack/react-query.gen';
import type { CourseAssessmentPreviewIssue, CourseEditDiff, CourseSubmission } from '@/services/client/types.gen';
import { CourseSimulatorPanel } from './course-assessment-preview';
import { CourseBlueprintPane, CourseCompetencyMatrixPane } from './course-blueprint-panes';
import type { CourseBuilderStepKey } from './course-builder-steps';

/** The preview names the step where each problem is fixed; these are the builder's tabs for them. */
const STEP_TAB: Record<string, { tab: CourseBuilderStepKey; label: string }> = {
  course: { tab: 'details', label: 'Course details' },
  outcomes: { tab: 'outcomes', label: 'Learning outcomes' },
  competencies: { tab: 'competencies', label: 'Competencies' },
  evaluation: { tab: 'master-rubric', label: 'Evaluation' },
  structure: { tab: 'assessment', label: 'Assessment structure' },
  lessons: { tab: 'lessons', label: 'Lessons' },
  tasks: { tab: 'tasks', label: 'Assessment tasks' },
  policy: { tab: 'policy', label: 'Policy' },
};

const STATE_LABEL: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  draft: { label: 'Draft', variant: 'secondary' },
  in_review: { label: 'Waiting for a moderator', variant: 'outline' },
  changes_requested: { label: 'Changes requested', variant: 'destructive' },
  rejected: { label: 'Rejected', variant: 'destructive' },
  published: { label: 'Published', variant: 'default' },
  published_with_pending_edit: { label: 'Published · edits in review', variant: 'outline' },
};

const STEP_STATE: Record<string, string> = {
  valid: 'Valid',
  valid_with_notes: 'Valid with notes',
  needs_fixing: 'Needs fixing',
  not_started: 'Not started',
};

const ACTION_LABEL: Record<string, string> = {
  submitted: 'Submitted for review',
  approved: 'Approved and published',
  changes_requested: 'Changes requested',
  rejected: 'Rejected',
  revoked: 'Approval revoked',
};

const when = (value: Date | string | null | undefined) => {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
};

/**
 * The builder's last step as in the studio: Review and submit, the simulator (all that remains of
 * the old Preview & Validate step: its validation, structure and matrix views were duplicates of
 * the review tab, the structure step and the matrix tab), the assessment blueprint and the
 * competency matrix as tabs. A live course's edit sits on a draft, so the blueprint and the
 * matrix read the draft while one is open, and the review tab lists what the edit changes.
 */
export function CourseSubmissionStep({
  courseUuid,
  courseCode,
  onGoToStep,
  onUnpublish,
  unpublishing,
}: {
  courseUuid: string;
  courseCode?: string | null;
  onGoToStep: (tab: CourseBuilderStepKey) => void;
  onUnpublish?: () => void;
  unpublishing?: boolean;
}) {
  const [tab, setTab] = useState('review');
  const changes = useQuery({
    ...getCourseEditChangesOptions({ path: { courseUuid } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
    refetchOnMount: 'always',
  });
  const diff = changes.data?.data as CourseEditDiff | undefined;
  const readUuid = diff?.draft_course_uuid ?? courseUuid;
  const filePrefix = (courseCode || 'course').toLowerCase();

  return (
    <Tabs value={tab} onValueChange={setTab} className='space-y-4'>
      <TabsList className='flex-wrap'>
        <TabsTrigger value='review'>Review and submit</TabsTrigger>
        <TabsTrigger value='simulation'>Simulation</TabsTrigger>
        <TabsTrigger value='blueprint'>Assessment blueprint</TabsTrigger>
        <TabsTrigger value='matrix'>Competency matrix</TabsTrigger>
      </TabsList>
      <TabsContent value='review'>
        <ReviewPane courseUuid={courseUuid} diff={diff} onGoToStep={onGoToStep} onUnpublish={onUnpublish} unpublishing={unpublishing} />
      </TabsContent>
      <TabsContent value='simulation'>
        {tab === 'simulation' && (
          <div className='space-y-3'>
            <p className='text-muted-foreground text-sm'>
              Run an imagined learner through the structure, the policy and the competency rules: pick a default score,
              attendance and per-task overrides. For the named edge cases (a failed mandatory criterion, missing work and the
              like) use <b>Try it out</b> on the Assessment policy step.
            </p>
            <CourseSimulatorPanel courseUuid={readUuid} />
          </div>
        )}
      </TabsContent>
      <TabsContent value='blueprint'>
        {tab === 'blueprint' && <CourseBlueprintPane courseUuid={readUuid} filePrefix={filePrefix} />}
      </TabsContent>
      <TabsContent value='matrix'>
        {tab === 'matrix' && <CourseCompetencyMatrixPane courseUuid={readUuid} filePrefix={filePrefix} />}
      </TabsContent>
    </Tabs>
  );
}

/** What a live course's open edit changes, as the moderator will see it. */
function ChangesSection({ diff }: { diff: CourseEditDiff }) {
  const rows = diff.changes ?? [];
  return (
    <section className='space-y-1'>
      <h3 className='text-sm font-semibold'>Changes since the published version</h3>
      <p className='text-muted-foreground text-xs'>
        {diff.lessons_added ?? 0} lessons added, {diff.lessons_removed ?? 0} removed, {diff.lessons_modified ?? 0} changed.
        {rows.length >= 300 ? ' The first 300 differences are listed.' : ''}
      </p>
      {rows.length === 0 ? (
        <p className='text-muted-foreground text-sm'>No differences. The draft matches the published version.</p>
      ) : (
        <div className='overflow-x-auto rounded-md border'>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Area</TableHead>
                <TableHead>Item</TableHead>
                <TableHead>Field</TableHead>
                <TableHead>From</TableHead>
                <TableHead>To</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row, index) => (
                <TableRow key={`${row.area}-${row.item}-${row.field}-${index}`}>
                  <TableCell className='align-top text-sm'>{row.area}</TableCell>
                  <TableCell className='align-top text-sm whitespace-normal'>{row.item || '—'}</TableCell>
                  <TableCell className='align-top text-sm'>{(row.field || '—').replaceAll('_', ' ')}</TableCell>
                  <TableCell className='max-w-64 align-top text-xs whitespace-normal'>{(row.from ?? '').slice(0, 140)}</TableCell>
                  <TableCell className='max-w-64 align-top text-xs whitespace-normal'>{(row.to ?? '').slice(0, 140)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}

/**
 * Review and submit: where the course stands, the blocking checks with a link to the step that fixes
 * each, content notes, the moderator's remarks and the review trail, and submitting to a moderator with
 * an optional note. A moderator then approves it, which publishes it, or sends it back with remarks.
 */
function ReviewPane({
  courseUuid,
  diff,
  onGoToStep,
  onUnpublish,
  unpublishing,
}: {
  courseUuid: string;
  diff: CourseEditDiff | undefined;
  onGoToStep: (tab: CourseBuilderStepKey) => void;
  onUnpublish?: () => void;
  unpublishing?: boolean;
}) {
  const client = useQueryClient();
  const query = useQuery({
    ...getCourseSubmissionOptions({ path: { courseUuid } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
  });
  const submit = useMutation(submitCourseForReviewMutation());
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState('');

  if (query.isLoading) return <Skeleton className='h-48 w-full' />;
  const data = query.data?.data as CourseSubmission | undefined;
  if (query.isError || !data) {
    return <p className='text-destructive text-sm'>{getErrorMessage(query.error ?? query.data, 'Could not load the review state.')}</p>;
  }

  const state = data.state ?? 'draft';
  const badge = STATE_LABEL[state] ?? { label: state, variant: 'secondary' as const };
  const blocking = data.blocking ?? [];
  const warnings = data.warnings ?? [];
  const notes = data.notes ?? [];
  const missing = data.missing_details ?? [];
  const history = data.history ?? [];
  const steps = data.steps ?? [];
  const total = data.total_steps ?? steps.length;
  const valid = data.valid_steps ?? 0;

  const send = async () => {
    try {
      const response = await submit.mutateAsync({ path: { courseUuid }, body: { reason: note.trim() || undefined } });
      if (response.error || response.success === false) throw new Error(getErrorMessage(response, 'Could not submit the course.'));
      toast.success('Submitted. A moderator reviews it next; it stays hidden from learners until approved.');
      setConfirming(false);
      setNote('');
      await Promise.all([
        client.invalidateQueries({ queryKey: getCourseSubmissionQueryKey({ path: { courseUuid } }) }),
        client.invalidateQueries({ queryKey: getCourseByUuidQueryKey({ path: { uuid: courseUuid } }) }),
      ]);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not submit the course.'));
    }
  };

  const goTo = (issue: CourseAssessmentPreviewIssue) => {
    const target = STEP_TAB[issue.step ?? ''];
    return target ? (
      <Button type='button' variant='link' size='sm' className='h-auto px-1 py-0' onClick={() => onGoToStep(target.tab)}>
        Go to {target.label.toLowerCase()}
      </Button>
    ) : null;
  };

  return (
    <div className='space-y-5'>
      <section className='space-y-3 rounded-md border p-4'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div className='flex items-center gap-2'>
            <h3 className='text-sm font-semibold'>Status</h3>
            <Badge variant={badge.variant}>{badge.label}</Badge>
          </div>
          <div className='flex flex-wrap gap-2'>
            {state === 'published' && onUnpublish && (
              <Button type='button' variant='outline' size='sm' disabled={unpublishing} onClick={onUnpublish}>
                {unpublishing ? <Spinner /> : null}
                Unpublish
              </Button>
            )}
            <Button type='button' disabled={!data.can_submit || submit.isPending} onClick={() => setConfirming(true)}>
              <Send className='h-4 w-4' /> Submit for review
            </Button>
          </div>
        </div>
        <p className='text-sm'>
          <b>Next:</b> {data.next}.
        </p>
        {data.reviewer_remarks && (
          <p className='bg-warning/10 border-warning/40 rounded-md border px-3 py-2 text-sm'>
            <b>Reviewer&apos;s remarks:</b> {data.reviewer_remarks}
          </p>
        )}
        <div className='space-y-1'>
          <div className='flex items-center justify-between text-xs'>
            <span>Readiness</span>
            <span>
              {valid} of {total} steps valid
            </span>
          </div>
          <div className='bg-muted h-2 overflow-hidden rounded-full' role='progressbar' aria-valuemin={0} aria-valuemax={total} aria-valuenow={valid} aria-label='Steps valid'>
            <div className='bg-primary h-full' style={{ width: `${total ? Math.round((valid / total) * 100) : 0}%` }} />
          </div>
          <ul className='mt-2 grid gap-1 sm:grid-cols-2'>
            {steps.map(step => {
              const target = STEP_TAB[step.key ?? ''];
              const ok = step.state === 'valid' || step.state === 'valid_with_notes';
              return (
                <li key={step.key} className='flex items-center justify-between gap-2 rounded-md border px-2 py-1 text-xs'>
                  <button type='button' className='flex items-center gap-1.5 hover:underline' onClick={() => target && onGoToStep(target.tab)}>
                    {ok ? <CheckCircle2 className='text-success h-3.5 w-3.5' /> : <CircleAlert className='text-destructive h-3.5 w-3.5' />}
                    {target?.label ?? step.key}
                  </button>
                  <span className={ok ? 'text-muted-foreground' : 'text-destructive'}>{STEP_STATE[step.state ?? ''] ?? step.state}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {(blocking.length > 0 || missing.length > 0) ? (
        <section className='bg-destructive/10 border-destructive/40 space-y-1 rounded-md border px-3 py-2'>
          <p className='text-sm font-semibold'>
            {blocking.length + missing.length} blocking {blocking.length + missing.length === 1 ? 'check' : 'checks'}
          </p>
          <ul className='list-disc space-y-0.5 pl-5 text-sm'>
            {missing.map(item => (
              <li key={item}>
                {item}.{' '}
                <Button type='button' variant='link' size='sm' className='h-auto px-1 py-0' onClick={() => onGoToStep('details')}>
                  Go to course details
                </Button>
              </li>
            ))}
            {blocking.map(issue => (
              <li key={`${issue.code}-${issue.subject_uuid ?? ''}`}>
                {issue.message} {goTo(issue)}
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className='bg-success/10 border-success/40 rounded-md border px-3 py-2 text-sm'>
          <b>All blocking checks passed.</b> Structure, weights, instruments and evidence links are valid. A person still needs to judge
          whether the content is good.
        </p>
      )}

      {warnings.length > 0 && (
        <section className='space-y-1'>
          <h3 className='flex items-center gap-1.5 text-sm font-semibold'>
            <AlertTriangle className='text-warning h-4 w-4' /> Warnings
          </h3>
          <ul className='list-disc space-y-0.5 pl-5 text-sm'>
            {warnings.map(issue => (
              <li key={`${issue.code}-${issue.subject_uuid ?? ''}`}>
                {issue.message} {goTo(issue)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {notes.length > 0 && (
        <section className='space-y-1'>
          <h3 className='flex items-center gap-1.5 text-sm font-semibold'>
            <Info className='h-4 w-4' /> Content notes
          </h3>
          <p className='text-muted-foreground text-xs'>Suggestions only. They do not block submitting.</p>
          <ul className='list-disc space-y-0.5 pl-5 text-sm'>
            {notes.map(issue => (
              <li key={`${issue.code}-${issue.subject_uuid ?? ''}`}>
                {issue.message} {goTo(issue)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {diff?.draft_course_uuid && <ChangesSection diff={diff} />}

      <section className='space-y-1'>
        <h3 className='text-sm font-semibold'>Review history</h3>
        {history.length === 0 ? (
          <p className='text-muted-foreground text-sm'>No review activity yet.</p>
        ) : (
          <ul className='divide-y rounded-md border'>
            {history.map((entry, index) => (
              <li key={`${entry.action}-${String(entry.at)}-${index}`} className='px-3 py-2 text-sm'>
                <p>
                  <b>{ACTION_LABEL[entry.action ?? ''] ?? entry.action}</b>
                  {entry.actor_name ? ` by ${entry.actor_name}` : ''}
                  <span className='text-muted-foreground ml-2 text-xs'>{when(entry.at)}</span>
                </p>
                {entry.reason && <p className='text-muted-foreground whitespace-pre-line text-xs'>{entry.reason}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className='sm:max-w-lg'>
          <DialogHeader>
            <DialogTitle>Submit for review?</DialogTitle>
            <DialogDescription>
              A moderator reviews the course next. It stays hidden from learners until approved; you can keep editing if changes are
              requested.
            </DialogDescription>
          </DialogHeader>
          <div className='space-y-1.5'>
            <Label htmlFor='submission-note'>What changed, and what should the reviewer look at? (optional)</Label>
            <Textarea id='submission-note' rows={4} maxLength={4000} value={note} onChange={event => setNote(event.target.value)} />
          </div>
          <DialogFooter>
            <Button type='button' variant='outline' onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button type='button' disabled={submit.isPending} onClick={() => void send()}>
              {submit.isPending ? <Spinner /> : null}
              Submit for review
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
