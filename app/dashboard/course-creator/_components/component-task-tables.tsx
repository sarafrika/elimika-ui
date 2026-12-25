'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import Spinner from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getErrorMessage } from '@/lib/error-utils';
import { STALE_TIMES } from '@/lib/query-client';
import {
  getCourseAssessmentPreviewQueryKey,
  getCourseEvaluationPlanQueryKey,
  getLineItemsQueryKey,
  listCourseTasksOptions,
  listCourseTasksQueryKey,
  updateCourseTaskMutation,
} from '@/services/client/@tanstack/react-query.gen';
import type { CourseAssessment, CourseTask } from '@/services/client/types.gen';
import { taskLabel } from './course-tasks-step';

const pct = (value: number | null | undefined) => (value == null ? '–' : `${value}%`);

/** Weights to 100%: equal shares, or the current ones kept in proportion; two decimals, the last takes the remainder. */
function balance(rows: { uuid: string; weight: number }[], mode: 'equal' | 'proportional'): Record<string, number> {
  const total = rows.reduce((sum, row) => sum + row.weight, 0);
  let assigned = 0;
  return Object.fromEntries(
    rows.map((row, index) => {
      const last = index === rows.length - 1;
      const raw = mode === 'equal' || total === 0 ? 100 / rows.length : (row.weight / total) * 100;
      const share = last ? Math.round((100 - assigned) * 100) / 100 : Math.round(raw * 100) / 100;
      assigned += share;
      return [row.uuid, share];
    })
  );
}

/**
 * The structure step's task tables, as in the studio: under each graded component, the tasks that
 * count in it with their weight, share of the course and mandatory flag, and a balance tool for
 * weighted components. Tasks themselves are made in the Assessment tasks step.
 */
export function ComponentTaskTables({
  courseUuid,
  components,
  disabled,
  onOpenTask,
}: {
  courseUuid: string;
  components: CourseAssessment[];
  disabled?: boolean;
  onOpenTask?: (lineItemUuid: string) => void;
}) {
  const client = useQueryClient();
  const query = useQuery({
    ...listCourseTasksOptions({ path: { courseUuid } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
  });
  const tasks = useMemo(() => (query.data?.data ?? []) as CourseTask[], [query.data]);
  const update = useMutation(updateCourseTaskMutation());
  const [weights, setWeights] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [balancing, setBalancing] = useState<(CourseAssessment & { uuid: string }) | null>(null);
  const graded = components.filter((component): component is CourseAssessment & { uuid: string } => Boolean(component.uuid) && !component.sync_class_attendance);

  const refresh = async (componentUuids: string[]) => {
    await Promise.all([
      client.invalidateQueries({ queryKey: listCourseTasksQueryKey({ path: { courseUuid } }) }),
      client.invalidateQueries({ queryKey: getCourseAssessmentPreviewQueryKey({ path: { courseUuid } }) }),
      client.invalidateQueries({ queryKey: getCourseEvaluationPlanQueryKey({ path: { courseUuid } }) }),
      ...componentUuids.map(assessmentUuid => client.invalidateQueries({ queryKey: getLineItemsQueryKey({ path: { courseUuid, assessmentUuid } }) })),
    ]);
  };

  const save = async (task: CourseTask, body: { weight_percentage?: number; mandatory_pass?: boolean }, componentUuid: string) => {
    if (!task.line_item_uuid) return;
    setBusy(task.line_item_uuid);
    try {
      const response = await update.mutateAsync({ path: { courseUuid, lineItemUuid: task.line_item_uuid }, body });
      if (response.error || response.success === false) throw new Error(getErrorMessage(response, 'Could not save the task.'));
      await refresh([componentUuid]);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not save the task.'));
    } finally {
      setBusy(null);
    }
  };

  const applyBalance = async (component: CourseAssessment & { uuid: string }, mode: 'equal' | 'proportional') => {
    const rows = tasks.filter(task => task.component_uuid === component.uuid && !task.formative && task.line_item_uuid);
    const shares = balance(rows.map(task => ({ uuid: task.line_item_uuid ?? '', weight: task.weight_percentage ?? 0 })), mode);
    setBusy(component.uuid);
    try {
      for (const task of rows) {
        const response = await update.mutateAsync({ path: { courseUuid, lineItemUuid: task.line_item_uuid ?? '' }, body: { weight_percentage: shares[task.line_item_uuid ?? ''] } });
        if (response.error || response.success === false) throw new Error(getErrorMessage(response, 'Could not balance the weights.'));
      }
      toast.success('Weights balanced to 100%.');
      setWeights({});
      await refresh([component.uuid]);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not balance the weights.'));
    } finally {
      setBusy(null);
      setBalancing(null);
    }
  };

  if (graded.length === 0) return null;
  if (query.isLoading) return <Skeleton className='h-32 w-full' />;

  return (
    <div className='space-y-4'>
      {graded.map(component => {
        const rows = tasks.filter(task => task.component_uuid === component.uuid);
        const weighted = component.aggregation_strategy === 'weighted_average';
        const equal = String(component.aggregation_strategy) === 'equal';
        const summative = rows.filter(task => !task.formative);
        const total = Math.round(summative.reduce((sum, task) => sum + (task.weight_percentage ?? 0), 0) * 100) / 100;
        const ok = equal ? summative.length > 0 : weighted ? Math.abs(total - 100) < 0.005 : summative.length > 0;
        return (
          <section key={component.uuid} className={`space-y-2 rounded-md border p-3 ${ok ? '' : 'border-warning'}`}>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <h3 className='text-sm font-semibold'>
                {component.title}: {component.weight_percentage ?? 0}% of the course
              </h3>
              {weighted && summative.length > 0 && (
                <Button type='button' variant='outline' size='sm' disabled={disabled || busy !== null} onClick={() => setBalancing(component)}>
                  Balance weights
                </Button>
              )}
            </div>
            {rows.length === 0 ? (
              <p className='text-muted-foreground text-sm'>No tasks in {component.title}. Add one in the Assessment tasks step and choose this component.</p>
            ) : (
              <div className='overflow-x-auto'>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Task</TableHead>
                      <TableHead>Lesson</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead className='text-right'>{weighted ? 'Task weight %' : equal ? 'Share' : 'Points'}</TableHead>
                      <TableHead className='text-right'>Course contribution</TableHead>
                      <TableHead>Mandatory</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map(task => {
                      const uuid = task.line_item_uuid ?? '';
                      const value = weights[uuid] ?? (task.weight_percentage != null ? String(task.weight_percentage) : '');
                      return (
                        <TableRow key={uuid}>
                          <TableCell>{taskLabel(task)}</TableCell>
                          <TableCell>{task.lesson_title ?? '–'}</TableCell>
                          <TableCell>{task.formative ? <Badge variant='outline'>Formative</Badge> : 'Summative'}</TableCell>
                          <TableCell className='text-right'>
                            {task.formative ? (
                              '0%'
                            ) : weighted ? (
                              <Input
                                type='number'
                                min={0}
                                max={100}
                                step={0.01}
                                className='ml-auto h-8 w-24 text-right'
                                aria-label={`${task.title} weight percent`}
                                value={value}
                                disabled={disabled || busy !== null}
                                onChange={event => setWeights(current => ({ ...current, [uuid]: event.target.value }))}
                                onBlur={() => {
                                  const next = Number(value);
                                  if (value.trim() === '' || Number.isNaN(next) || next < 0 || next > 100 || next === task.weight_percentage) return;
                                  void save(task, { weight_percentage: next }, component.uuid);
                                }}
                              />
                            ) : equal ? (
                              `${Math.round((100 / Math.max(summative.length, 1)) * 100) / 100}%`
                            ) : (
                              `${task.max_score ?? '–'} pts`
                            )}
                          </TableCell>
                          <TableCell className='text-right font-medium'>{task.formative ? '0%' : pct(task.course_contribution_percentage)}</TableCell>
                          <TableCell>
                            {task.formative ? (
                              '—'
                            ) : (
                              <Checkbox
                                checked={Boolean(task.mandatory_pass)}
                                disabled={disabled || busy !== null}
                                aria-label={`${task.title} is mandatory`}
                                onCheckedChange={checked => void save(task, { mandatory_pass: checked === true }, component.uuid)}
                              />
                            )}
                          </TableCell>
                          <TableCell>
                            {busy === uuid ? (
                              <Spinner />
                            ) : onOpenTask ? (
                              <Button type='button' variant='link' size='sm' className='px-0' onClick={() => onOpenTask(uuid)}>
                                Open
                              </Button>
                            ) : null}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
            {rows.length > 0 && (
              <p className='text-sm'>
                {equal ? (
                  'Tasks share this component equally.'
                ) : weighted ? (
                  <>
                    Task weights total <b>{total}%</b>
                    {ok ? '.' : total < 100 ? `. ${Math.round((100 - total) * 100) / 100}% not allocated.` : `. Over by ${Math.round((total - 100) * 100) / 100}%.`}
                  </>
                ) : (
                  'Tasks count by their points.'
                )}{' '}
                <Badge variant={ok ? 'default' : 'destructive'}>{ok ? 'Valid' : 'Needs fixing'}</Badge>
              </p>
            )}
          </section>
        );
      })}

      {balancing && (
        <BalanceDialog
          component={balancing}
          rows={tasks.filter(task => task.component_uuid === balancing.uuid && !task.formative)}
          busy={busy !== null}
          onClose={() => setBalancing(null)}
          onApply={mode => void applyBalance(balancing, mode)}
        />
      )}
    </div>
  );
}

function BalanceDialog({
  component,
  rows,
  busy,
  onClose,
  onApply,
}: {
  component: CourseAssessment;
  rows: CourseTask[];
  busy: boolean;
  onClose: () => void;
  onApply: (mode: 'equal' | 'proportional') => void;
}) {
  const [mode, setMode] = useState<'equal' | 'proportional'>('equal');
  const equal = balance(rows.map(task => ({ uuid: task.line_item_uuid ?? '', weight: task.weight_percentage ?? 0 })), 'equal');
  const proportional = balance(rows.map(task => ({ uuid: task.line_item_uuid ?? '', weight: task.weight_percentage ?? 0 })), 'proportional');
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='sm:max-w-xl'>
        <DialogHeader>
          <DialogTitle>Balance weights to 100%</DialogTitle>
          <DialogDescription>The tasks in {component.title}, now and after each choice.</DialogDescription>
        </DialogHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Task</TableHead>
              <TableHead className='text-right'>Now</TableHead>
              <TableHead className='text-right'>Equal shares</TableHead>
              <TableHead className='text-right'>Keep proportions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(task => (
              <TableRow key={task.line_item_uuid}>
                <TableCell>{task.title}</TableCell>
                <TableCell className='text-right'>{pct(task.weight_percentage)}</TableCell>
                <TableCell className='text-right'>{equal[task.line_item_uuid ?? '']}%</TableCell>
                <TableCell className='text-right'>{proportional[task.line_item_uuid ?? '']}%</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <fieldset className='flex gap-4 text-sm'>
          <legend className='sr-only'>Which one?</legend>
          <label className='flex items-center gap-2'>
            <input type='radio' name='balance-mode' checked={mode === 'equal'} onChange={() => setMode('equal')} /> Equal shares
          </label>
          <label className='flex items-center gap-2'>
            <input type='radio' name='balance-mode' checked={mode === 'proportional'} onChange={() => setMode('proportional')} /> Keep proportions
          </label>
        </fieldset>
        <DialogFooter>
          <Button type='button' variant='outline' onClick={onClose}>
            Cancel
          </Button>
          <Button type='button' disabled={busy} onClick={() => onApply(mode)}>
            {busy ? <Spinner /> : null}
            Apply weights
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
