'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Link2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import Spinner from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getErrorMessage } from '@/lib/error-utils';
import { STALE_TIMES } from '@/lib/query-client';
import {
  getCourseAssessmentPreviewQueryKey,
  getCourseLessonPlanOptions,
  getCourseLessonPlanQueryKey,
  getCourseSubmissionQueryKey,
  linkLessonPlanCompetenciesMutation,
  updateLessonPlanMutation,
} from '@/services/client/@tanstack/react-query.gen';
import type { CourseLessonPlan, CourseLessonPlanLesson } from '@/services/client/types.gen';

/**
 * The Lessons step's Lesson plan tab, as in the studio: each lesson names the competencies it teaches and
 * any outcomes beyond them, or says it is deliberately not assessed. Planned is what you teach; assessed is
 * what the lesson's tasks collect evidence for.
 */
export function CourseLessonPlanTab({ courseUuid, onGoToTasks }: { courseUuid: string; onGoToTasks?: () => void }) {
  const client = useQueryClient();
  const query = useQuery({
    ...getCourseLessonPlanOptions({ path: { courseUuid } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
  });
  const [selected, setSelected] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);

  /** A save answers with the plan it saved, which on a live course is the draft's; show that. */
  const accept = async (plan: CourseLessonPlan | undefined) => {
    if (plan) client.setQueryData(getCourseLessonPlanQueryKey({ path: { courseUuid } }), { success: true, data: plan, message: '' });
    await Promise.all([
      client.invalidateQueries({ queryKey: getCourseAssessmentPreviewQueryKey({ path: { courseUuid } }) }),
      client.invalidateQueries({ queryKey: getCourseSubmissionQueryKey({ path: { courseUuid } }) }),
    ]);
  };

  if (query.isLoading) return <Skeleton className='h-48 w-full' />;
  const plan = query.data?.data as CourseLessonPlan | undefined;
  if (query.isError || !plan) {
    return <p className='text-destructive text-sm'>{getErrorMessage(query.error ?? query.data, 'Could not load the lesson plans.')}</p>;
  }
  const lessons = plan.lessons ?? [];
  const lesson = lessons.find(item => item.lesson_uuid === selected);

  if (lesson) {
    return (
      <LessonPlanDetail
        key={lesson.lesson_uuid}
        courseUuid={courseUuid}
        plan={plan}
        lesson={lesson}
        onBack={() => setSelected(null)}
        onSaved={accept}
        onGoToTasks={onGoToTasks}
      />
    );
  }

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-start justify-between gap-2'>
        <div>
          <p className='text-[15px] font-semibold'>Lesson plan</p>
          <p className='text-muted-foreground text-xs'>Planned is what you teach. Assessed is what tasks collect evidence for.</p>
        </div>
        {lessons.length > 0 && (plan.competencies ?? []).length > 0 && (
          <Button type='button' variant='outline' size='sm' onClick={() => setLinking(true)}>
            <Link2 className='h-3.5 w-3.5' /> Link competencies to lessons
          </Button>
        )}
      </div>
      <div className='flex flex-wrap gap-4 text-xs'>
        <span>
          <b>{plan.planned_lessons ?? 0}</b> of {lessons.length} lessons planned
        </span>
        <span className={(plan.not_assessed_yet ?? 0) > 0 ? 'text-warning' : 'text-muted-foreground'}>
          <b>{plan.not_assessed_yet ?? 0}</b> planned {plan.not_assessed_yet === 1 ? 'competency' : 'competencies'} not assessed yet
        </span>
        <span className={(plan.lessons_without_tasks ?? 0) > 0 ? 'text-destructive' : 'text-muted-foreground'}>
          <b>{plan.lessons_without_tasks ?? 0}</b> {plan.lessons_without_tasks === 1 ? 'lesson' : 'lessons'} without tasks
        </span>
      </div>
      {lessons.length === 0 ? (
        <p className='text-muted-foreground rounded-md border px-3 py-6 text-center text-sm'>
          No lessons yet. Lessons hold the teaching plan and its assessments.
        </p>
      ) : (
        <div className='overflow-x-auto rounded-md border'>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Lesson</TableHead>
                <TableHead>Pages</TableHead>
                <TableHead>Practice</TableHead>
                <TableHead>Planned</TableHead>
                <TableHead>Assessed</TableHead>
                <TableHead className='min-w-48'>Not assessed yet</TableHead>
                <TableHead>Tasks</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {lessons.map(row => (
                <TableRow key={row.lesson_uuid}>
                  <TableCell className='whitespace-normal'>
                    <span className='text-muted-foreground mr-1 text-xs'>{row.lesson_number}.</span>
                    {row.title}
                  </TableCell>
                  <TableCell>{row.content_count ? row.content_count : <Badge variant='outline'>None</Badge>}</TableCell>
                  <TableCell>{row.practice_count ?? 0}</TableCell>
                  <TableCell>{row.planned_competencies?.length ?? 0}</TableCell>
                  <TableCell>{row.assessed_competencies?.length ?? 0}</TableCell>
                  <TableCell className='whitespace-normal'>
                    {row.not_assessed_yet?.length ? (
                      <span className='text-warning text-xs'>{row.not_assessed_yet.map(c => c.name).join(', ')}</span>
                    ) : row.assessment_exempt ? (
                      <Badge variant='secondary'>Not assessed by design</Badge>
                    ) : (
                      <span className='text-muted-foreground text-xs'>None</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {row.task_count ? (
                      row.task_count
                    ) : row.assessment_exempt ? (
                      <span className='text-muted-foreground text-xs'>None</span>
                    ) : (
                      <Badge variant='destructive'>No tasks</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <Button
                      type='button'
                      variant='outline'
                      size='sm'
                      className='h-7'
                      aria-label={`Open the plan for ${row.title}`}
                      onClick={() => setSelected(row.lesson_uuid ?? null)}
                    >
                      Open
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {linking && <LinkDialog courseUuid={courseUuid} plan={plan} onClose={() => setLinking(false)} onSaved={accept} />}
    </div>
  );
}

function LessonPlanDetail({
  courseUuid,
  plan,
  lesson,
  onBack,
  onSaved,
  onGoToTasks,
}: {
  courseUuid: string;
  plan: CourseLessonPlan;
  lesson: CourseLessonPlanLesson;
  onBack: () => void;
  onSaved: (plan: CourseLessonPlan | undefined) => Promise<void>;
  onGoToTasks?: () => void;
}) {
  const competencies = plan.competencies ?? [];
  const outcomes = plan.outcomes ?? [];
  const assessed = useMemo(() => new Set((lesson.assessed_competencies ?? []).map(c => c.uuid)), [lesson]);
  const [planned, setPlanned] = useState<string[]>((lesson.planned_competencies ?? []).map(c => c.uuid ?? '').filter(Boolean));
  const [extra, setExtra] = useState<string[]>((lesson.extra_outcomes ?? []).map(o => o.uuid ?? '').filter(Boolean));
  const [rationale, setRationale] = useState(lesson.outcome_rationale ?? '');
  const [exempt, setExempt] = useState(Boolean(lesson.assessment_exempt));
  const [reason, setReason] = useState(lesson.exemption_reason ?? '');
  const save = useMutation(updateLessonPlanMutation());

  const served = useMemo(
    () => new Set(competencies.filter(c => planned.includes(c.uuid ?? '')).flatMap(c => c.outcome_uuids ?? [])),
    [competencies, planned]
  );
  // An outcome the planned competencies now serve is no longer "beyond" them.
  useEffect(() => setExtra(current => current.filter(uuid => !served.has(uuid))), [served]);
  const beyond = outcomes.filter(o => !served.has(o.uuid ?? ''));
  const servedOutcomes = outcomes.filter(o => served.has(o.uuid ?? ''));
  const problem = exempt && reason.trim() === '' ? 'Say why the lesson is not assessed.' : null;
  // What the tasks assess that the plan, as ticked now, leaves out.
  const unplanned = (lesson.assessed_competencies ?? []).filter(c => !planned.includes(c.uuid ?? ''));

  const submit = async () => {
    if (problem) return;
    try {
      const response = await save.mutateAsync({
        path: { courseUuid, lessonUuid: lesson.lesson_uuid ?? '' },
        body: {
          planned_competency_uuids: planned,
          extra_outcome_uuids: extra,
          outcome_rationale: extra.length ? rationale.trim() || undefined : undefined,
          assessment_exempt: exempt,
          exemption_reason: exempt ? reason.trim() : undefined,
        },
      });
      if (response.error || response.success === false) throw new Error(getErrorMessage(response, 'Could not save the lesson plan.'));
      toast.success(`Lesson ${lesson.lesson_number} plan saved.`);
      await onSaved(response.data as CourseLessonPlan | undefined);
      onBack();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not save the lesson plan.'));
    }
  };

  const toggle = (list: string[], set: (next: string[]) => void, uuid: string, on: boolean) =>
    set(on ? [...list, uuid] : list.filter(item => item !== uuid));

  return (
    <div className='space-y-5'>
      <Button type='button' variant='ghost' size='sm' className='-ml-2' onClick={onBack}>
        <ArrowLeft className='h-4 w-4' /> All lessons
      </Button>
      <div>
        <p className='text-muted-foreground text-xs'>Lesson {lesson.lesson_number}</p>
        <p className='text-[15px] font-semibold'>{lesson.title}</p>
      </div>

      <section className='space-y-2 rounded-md border p-4'>
        <p className='text-sm font-semibold'>Competencies and outcomes</p>
        {competencies.length === 0 ? (
          <p className='text-muted-foreground text-sm'>The course has no competencies yet. Add them in the Competencies step.</p>
        ) : (
          <fieldset className='space-y-1.5'>
            <legend className='text-muted-foreground mb-1 text-xs'>Planned competencies</legend>
            {competencies.map(c => {
              const uuid = c.uuid ?? '';
              const on = planned.includes(uuid);
              return (
                <label key={uuid} className='flex items-center gap-2 text-sm'>
                  <Checkbox checked={on} onCheckedChange={value => toggle(planned, setPlanned, uuid, value === true)} />
                  <span className='text-muted-foreground font-mono text-xs'>{c.code}</span>
                  {c.name}
                  {assessed.has(uuid) ? (
                    <Badge variant='secondary'>Assessed</Badge>
                  ) : on ? (
                    <Badge variant='outline' className='border-warning/40 text-warning'>
                      Not assessed yet
                    </Badge>
                  ) : null}
                </label>
              );
            })}
          </fieldset>
        )}
        <p className='text-sm'>
          <b>Outcomes from these competencies:</b>{' '}
          {servedOutcomes.length ? servedOutcomes.map(o => `${o.code} ${o.description}`).join('; ') : 'none'}
        </p>
        <details className='rounded-md border px-3 py-2' open={extra.length > 0}>
          <summary className='cursor-pointer text-sm'>Outcomes taught beyond these competencies ({extra.length})</summary>
          <div className='mt-2 space-y-1.5'>
            {beyond.length === 0 ? (
              <p className='text-muted-foreground text-xs'>Every outcome is served by a planned competency.</p>
            ) : (
              beyond.map(o => {
                const uuid = o.uuid ?? '';
                return (
                  <label key={uuid} className='flex items-start gap-2 text-sm'>
                    <Checkbox className='mt-0.5' checked={extra.includes(uuid)} onCheckedChange={value => toggle(extra, setExtra, uuid, value === true)} />
                    <span>
                      <span className='text-muted-foreground mr-1 font-mono text-xs'>{o.code}</span>
                      {o.description}
                    </span>
                  </label>
                );
              })
            )}
            {extra.length > 0 && (
              <div className='space-y-1 pt-1'>
                <Label htmlFor='plan-rationale'>Why does this lesson plan broader outcomes?</Label>
                <Input id='plan-rationale' maxLength={1000} value={rationale} onChange={event => setRationale(event.target.value)} />
              </div>
            )}
          </div>
        </details>
      </section>

      <section className='space-y-2 rounded-md border p-4'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <p className='text-sm font-semibold'>Assessment</p>
          {onGoToTasks && (
            <Button type='button' variant='outline' size='sm' className='h-7' onClick={onGoToTasks}>
              Go to assessment tasks
            </Button>
          )}
        </div>
        <p className='text-sm'>
          {lesson.task_count ? `${lesson.task_count} ${lesson.task_count === 1 ? 'task' : 'tasks'} in this lesson.` : 'No tasks in this lesson yet.'}
          {unplanned.length > 0 && (
            <span className='text-muted-foreground'>
              {' '}
              They also assess {unplanned.map(c => c.name).join(', ')}, which this lesson does not plan.
            </span>
          )}
        </p>
        <label className='flex items-center gap-2 text-sm'>
          <Checkbox checked={exempt} onCheckedChange={value => setExempt(value === true)} />
          This lesson is deliberately not assessed
        </label>
        {exempt && (
          <div className='space-y-1'>
            <Label htmlFor='plan-reason'>Reason</Label>
            <Input id='plan-reason' maxLength={500} value={reason} onChange={event => setReason(event.target.value)} />
          </div>
        )}
      </section>

      <div className='flex items-center justify-end gap-2'>
        {problem && <p className='text-destructive mr-auto text-xs'>{problem}</p>}
        <Button type='button' variant='outline' onClick={onBack}>
          Cancel
        </Button>
        <Button type='button' disabled={save.isPending || Boolean(problem)} onClick={() => void submit()}>
          {save.isPending ? <Spinner /> : null}
          Save lesson plan
        </Button>
      </div>
    </div>
  );
}

function LinkDialog({
  courseUuid,
  plan,
  onClose,
  onSaved,
}: {
  courseUuid: string;
  plan: CourseLessonPlan;
  onClose: () => void;
  onSaved: (plan: CourseLessonPlan | undefined) => Promise<void>;
}) {
  const [lessons, setLessons] = useState<string[]>([]);
  const [competencies, setCompetencies] = useState<string[]>([]);
  const link = useMutation(linkLessonPlanCompetenciesMutation());
  const toggle = (list: string[], set: (next: string[]) => void, uuid: string, on: boolean) =>
    set(on ? [...list, uuid] : list.filter(item => item !== uuid));

  const submit = async () => {
    try {
      const response = await link.mutateAsync({
        path: { courseUuid },
        body: { lesson_uuids: lessons, competency_uuids: competencies },
      });
      if (response.error || response.success === false) throw new Error(getErrorMessage(response, 'Could not link the competencies.'));
      toast.success('Lesson plans updated.');
      await onSaved(response.data as CourseLessonPlan | undefined);
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not link the competencies.'));
    }
  };

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='max-h-[85vh] overflow-y-auto sm:max-w-2xl'>
        <DialogHeader>
          <DialogTitle>Link competencies to lessons</DialogTitle>
          <DialogDescription>Adds the choices below. Nothing already linked is removed.</DialogDescription>
        </DialogHeader>
        <div className='grid gap-4 sm:grid-cols-2'>
          <fieldset className='space-y-1.5'>
            <legend className='mb-1 text-sm font-medium'>Lessons</legend>
            {(plan.lessons ?? []).map(lesson => {
              const uuid = lesson.lesson_uuid ?? '';
              return (
                <label key={uuid} className='flex items-center gap-2 text-sm'>
                  <Checkbox checked={lessons.includes(uuid)} onCheckedChange={value => toggle(lessons, setLessons, uuid, value === true)} />
                  {lesson.lesson_number}. {lesson.title}
                </label>
              );
            })}
          </fieldset>
          <fieldset className='space-y-1.5'>
            <legend className='mb-1 text-sm font-medium'>Competencies</legend>
            {(plan.competencies ?? []).map(c => {
              const uuid = c.uuid ?? '';
              return (
                <label key={uuid} className='flex items-center gap-2 text-sm'>
                  <Checkbox
                    checked={competencies.includes(uuid)}
                    onCheckedChange={value => toggle(competencies, setCompetencies, uuid, value === true)}
                  />
                  <span className='text-muted-foreground font-mono text-xs'>{c.code}</span>
                  {c.name}
                </label>
              );
            })}
          </fieldset>
        </div>
        <DialogFooter>
          <Button type='button' variant='outline' onClick={onClose}>
            Cancel
          </Button>
          <Button type='button' disabled={link.isPending || !lessons.length || !competencies.length} onClick={() => void submit()}>
            {link.isPending ? <Spinner /> : null}
            Link
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
