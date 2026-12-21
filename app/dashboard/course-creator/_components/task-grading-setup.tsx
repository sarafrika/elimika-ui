'use client';

import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, SlidersHorizontal } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import Spinner from '@/components/ui/spinner';
import { getErrorMessage } from '@/lib/error-utils';
import { STALE_TIMES } from '@/lib/query-client';
import {
  createLineItemMutation,
  deleteLineItemMutation,
  getCourseEvaluationPlanQueryKey,
  getLineItemsOptions,
  getLineItemsQueryKey,
  getRubricMatrixOptions,
  updateLineItemMutation,
} from '@/services/client/@tanstack/react-query.gen';
import type {
  CourseAssessment,
  CourseAssessmentLineItem,
  CourseAssessmentLineItemCriterion,
} from '@/services/client/types.gen';
import { useOutcomeRubrics } from './outcome-rubrics-picker';

export type GradableTask = {
  kind: 'Quiz' | 'Assignment';
  uuid: string;
  lessonUuid: string;
  title: string;
};

type Selection = Record<string, { rubricUuid: string; weight: string }>;

const MAX_LOOKUPS = 12;

/** Which of the course's components (never the attendance one) each task may be graded under. */
function gradableComponents(components: readonly CourseAssessment[]) {
  return components.filter(
    (component): component is CourseAssessment & { uuid: string } =>
      Boolean(component.uuid) && !component.sync_class_attendance
  );
}

/**
 * Step 7 of the builder, per task: the component it is graded under, its weight within that
 * component, and the criteria it is marked on, picked from the master rubric with their own
 * weights. Saved as the task's gradebook line item (`criteria` rows); no selection means every
 * criterion of the task's rubrics, equally weighted.
 */
export function TaskGradingSetup({
  courseUuid,
  task,
  components,
  disabled,
}: {
  courseUuid: string;
  task: GradableTask;
  components: readonly CourseAssessment[];
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const client = useQueryClient();
  const gradable = useMemo(() => gradableComponents(components), [components]);

  const lineItemQueries = useQueries({
    queries: gradable.slice(0, MAX_LOOKUPS).map(component => ({
      ...getLineItemsOptions({ path: { courseUuid, assessmentUuid: component.uuid } }),
      staleTime: STALE_TIMES.entity,
    })),
  });
  const lineItemsLoading = lineItemQueries.some(query => query.isPending);
  const lineItemsFailed = lineItemQueries.some(query => query.isError);
  const existing = useMemo(() => {
    for (const [index, query] of lineItemQueries.entries()) {
      const component = gradable[index];
      const items = Array.isArray(query.data?.data) ? query.data.data : [];
      const item = items.find(entry =>
        task.kind === 'Quiz' ? entry.quiz_uuid === task.uuid : entry.assignment_uuid === task.uuid
      );
      if (item?.uuid && component) return { item, component };
    }
    return null;
  }, [lineItemQueries, gradable, task]);

  const summary = lineItemsLoading
    ? 'Loading grading…'
    : lineItemsFailed && !existing
      ? 'Could not load the grading; try again shortly'
      : existing
      ? `${existing.component.title}${
          existing.item.weight_percentage != null ? ` · ${existing.item.weight_percentage}% of it` : ''
        } · ${
          existing.item.criteria?.length
            ? `${existing.item.criteria.length} criteria`
            : (existing.item.rubric_uuids?.length ?? existing.component.rubric_uuids?.length)
              ? 'whole rubrics'
              : 'raw score'
        }`
      : 'Not graded under a component yet';

  return (
    <div className='border-border/70 bg-background/60 rounded-lg border'>
      <button
        type='button'
        className='hover:bg-muted/50 flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left'
        aria-expanded={open}
        onClick={() => setOpen(current => !current)}
      >
        <span className='flex min-w-0 items-center gap-2 text-sm'>
          <SlidersHorizontal className='text-primary h-4 w-4 shrink-0' />
          <span className='font-medium'>Grading</span>
          <span className='text-muted-foreground truncate'>{summary}</span>
        </span>
        {open ? <ChevronUp className='h-4 w-4 shrink-0' /> : <ChevronDown className='h-4 w-4 shrink-0' />}
      </button>
      {open && !lineItemsLoading && (
        <GradingForm
          key={existing?.item.uuid ?? 'new'}
          courseUuid={courseUuid}
          task={task}
          components={gradable}
          existing={existing}
          disabled={disabled}
          onSaved={async affected => {
            await Promise.all([
              ...affected.map(assessmentUuid =>
                client.invalidateQueries({
                  queryKey: getLineItemsQueryKey({ path: { courseUuid, assessmentUuid } }),
                })
              ),
              client.invalidateQueries({
                queryKey: getCourseEvaluationPlanQueryKey({ path: { courseUuid } }),
              }),
            ]);
          }}
        />
      )}
    </div>
  );
}

function GradingForm({
  courseUuid,
  task,
  components,
  existing,
  disabled,
  onSaved,
}: {
  courseUuid: string;
  task: GradableTask;
  components: readonly (CourseAssessment & { uuid: string })[];
  existing: { item: CourseAssessmentLineItem; component: CourseAssessment & { uuid: string } } | null;
  disabled?: boolean;
  onSaved: (affectedAssessmentUuids: string[]) => Promise<void>;
}) {
  const master = useOutcomeRubrics(courseUuid);
  const matrixQueries = useQueries({
    queries: master.options.slice(0, MAX_LOOKUPS).map(rubric => ({
      ...getRubricMatrixOptions({ path: { rubricUuid: rubric.uuid } }),
      staleTime: STALE_TIMES.entity,
    })),
  });
  const rubrics = useMemo(
    () =>
      master.options.slice(0, MAX_LOOKUPS).map((rubric, index) => {
        const matrix = matrixQueries[index]?.data?.data;
        return {
          uuid: rubric.uuid,
          title: rubric.title,
          competencies: rubric.competencies,
          loading: matrixQueries[index]?.isPending ?? true,
          criteria: (matrix?.criteria ?? []).flatMap(criterion =>
            criterion.uuid ? [{ uuid: criterion.uuid, name: criterion.component_name ?? 'Criterion' }] : []
          ),
        };
      }),
    [master.options, matrixQueries]
  );

  const [componentUuid, setComponentUuid] = useState(existing?.component.uuid ?? components[0]?.uuid ?? '');
  const [weight, setWeight] = useState(
    existing?.item.weight_percentage != null ? String(existing.item.weight_percentage) : ''
  );
  const [selection, setSelection] = useState<Selection>(() =>
    Object.fromEntries(
      (existing?.item.criteria ?? []).flatMap(row =>
        row.criteria_uuid && row.rubric_uuid
          ? [[row.criteria_uuid, { rubricUuid: row.rubric_uuid, weight: String(row.weight_percentage ?? '') }]]
          : []
      )
    )
  );
  const component = components.find(item => item.uuid === componentUuid);
  const weighted = component?.aggregation_strategy === 'weighted_average';
  const selected = Object.entries(selection);
  const total = selected.reduce((sum, [, row]) => sum + (Number(row.weight) || 0), 0);
  const totalOk = selected.length === 0 || Math.abs(total - 100) < 0.005;
  const weightOk = !weighted || (Number(weight) > 0 && Number(weight) <= 100);

  const create = useMutation(createLineItemMutation());
  const update = useMutation(updateLineItemMutation());
  const remove = useMutation(deleteLineItemMutation());
  const saving = create.isPending || update.isPending || remove.isPending;

  const toggle = (rubricUuid: string, criteriaUuid: string) =>
    setSelection(current => {
      if (current[criteriaUuid]) {
        const { [criteriaUuid]: _dropped, ...rest } = current;
        return rest;
      }
      return { ...current, [criteriaUuid]: { rubricUuid, weight: '' } };
    });

  const save = async () => {
    if (!component || !totalOk || !weightOk) return;
    const rubricUuids = [...new Set(selected.map(([, row]) => row.rubricUuid))];
    const body = {
      course_assessment_uuid: component.uuid,
      title: existing?.item.title ?? task.title,
      description: existing?.item.description,
      item_type: existing?.item.item_type ?? (task.kind === 'Quiz' ? ('quiz' as const) : ('practical' as const)),
      quiz_uuid: task.kind === 'Quiz' ? task.uuid : undefined,
      assignment_uuid: task.kind === 'Assignment' ? task.uuid : undefined,
      // A saved task keeps its binding (possibly none: another task may hold the lesson's cell).
      lesson_uuid: existing ? (existing.item.lesson_uuid ?? undefined) : task.lessonUuid,
      max_score: existing?.item.max_score ?? 100,
      weight_percentage: weighted ? Number(weight) : (existing?.item.weight_percentage ?? undefined),
      display_order: existing?.item.display_order ?? 1,
      active: true,
      rubric_uuids: rubricUuids.length ? rubricUuids : (existing?.item.rubric_uuids ?? []),
      criteria: selected.map(([criteriaUuid, row], index) => ({
        rubric_uuid: row.rubricUuid,
        criteria_uuid: criteriaUuid,
        weight_percentage: Number(row.weight),
        display_order: index + 1,
      })),
    };
    const failed = (response: unknown) =>
      response && typeof response === 'object' && (('error' in response && response.error) || ('success' in response && response.success === false));
    type Payload = Omit<typeof body, 'lesson_uuid'> & { lesson_uuid?: string };
    // The client throws on a 4xx, so a refusal arrives either way: as a thrown error or an error body.
    const send = async (payload: Payload) => {
      try {
        const response =
          existing && existing.component.uuid === component.uuid && existing.item.uuid
            ? await update.mutateAsync({
                path: { courseUuid, assessmentUuid: component.uuid, lineItemUuid: existing.item.uuid },
                body: payload,
              })
            : await create.mutateAsync({ path: { courseUuid, assessmentUuid: component.uuid }, body: payload });
        if (failed(response)) throw new Error(getErrorMessage(response, 'Could not save the grading.'));
      } catch (error) {
        throw new Error(getErrorMessage(error, 'Could not save the grading.'));
      }
    };
    try {
      const affected = [component.uuid];
      if (existing?.item.uuid && existing.component.uuid !== component.uuid) {
        // Moving between components: the gradebook keys the item by its component.
        const dropped = await remove.mutateAsync({
          path: { courseUuid, assessmentUuid: existing.component.uuid, lineItemUuid: existing.item.uuid },
        });
        if (failed(dropped)) throw new Error(getErrorMessage(dropped, 'Could not move the task.'));
        affected.push(existing.component.uuid);
      }
      try {
        await send(body);
      } catch (error) {
        // The component already grades this lesson through another task; keep this task unbound to the lesson.
        if (body.lesson_uuid && /cell for lesson/i.test(getErrorMessage(error, ''))) {
          await send({ ...body, lesson_uuid: undefined });
        } else {
          throw error;
        }
      }
      toast.success('Grading saved.');
      await onSaved(affected);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not save the grading.'));
    }
  };

  return (
    <div className='space-y-4 border-t px-3 py-3'>
      <div className='grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]'>
        <div className='space-y-1.5'>
          <p className='text-muted-foreground text-xs font-medium'>Graded under</p>
          <Select value={componentUuid} disabled={disabled || saving} onValueChange={setComponentUuid}>
            <SelectTrigger className='w-full' aria-label={`Component for ${task.title}`}>
              <SelectValue placeholder='Choose a component…' />
            </SelectTrigger>
            <SelectContent>
              {components.map(item => (
                <SelectItem key={item.uuid} value={item.uuid}>
                  {item.title} ({item.weight_percentage ?? 0}% of the course)
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {weighted && (
          <div className='space-y-1.5'>
            <p className='text-muted-foreground text-xs font-medium'>Weight in component</p>
            <div className='flex items-center gap-1'>
              <Input
                type='number'
                min={0.01}
                max={100}
                step={0.01}
                value={weight}
                aria-label={`Weight of ${task.title} within its component`}
                aria-invalid={!weightOk}
                disabled={disabled || saving}
                onChange={event => setWeight(event.target.value)}
              />
              <span className='text-muted-foreground text-sm'>%</span>
            </div>
          </div>
        )}
      </div>

      <div className='space-y-2'>
        <div className='flex flex-wrap items-baseline justify-between gap-2'>
          <p className='text-muted-foreground text-xs font-medium'>
            Criteria this task is marked on (from the master rubric)
          </p>
          {selected.length > 0 && (
            <Badge variant={totalOk ? 'secondary' : 'destructive'}>Total {Math.round(total * 100) / 100}%</Badge>
          )}
        </div>
        {master.query.isLoading ? (
          <Skeleton className='h-16 w-full' />
        ) : rubrics.length === 0 ? (
          <p className='text-muted-foreground text-sm'>
            No master rubric yet: link rubrics to the competencies on step 3 first.
          </p>
        ) : (
          <div className='space-y-3'>
            {rubrics.map(rubric => (
              <div key={rubric.uuid} className='space-y-1'>
                <p className='text-sm font-medium'>
                  {rubric.title}
                  {rubric.competencies.length > 0 && (
                    <span className='text-muted-foreground font-normal'> · {rubric.competencies.join(', ')}</span>
                  )}
                </p>
                {rubric.loading ? (
                  <Skeleton className='h-8 w-full' />
                ) : rubric.criteria.length === 0 ? (
                  <p className='text-muted-foreground text-xs'>This rubric has no criteria yet.</p>
                ) : (
                  <ul className='grid gap-1 sm:grid-cols-2'>
                    {rubric.criteria.map(criterion => {
                      const row = selection[criterion.uuid];
                      return (
                        <li key={criterion.uuid} className='flex items-center gap-2 rounded-md border px-2 py-1.5'>
                          <Checkbox
                            checked={Boolean(row)}
                            disabled={disabled || saving}
                            aria-label={`Mark ${task.title} on ${criterion.name}`}
                            onCheckedChange={() => toggle(rubric.uuid, criterion.uuid)}
                          />
                          <span className='min-w-0 flex-1 truncate text-sm'>{criterion.name}</span>
                          {row && (
                            <span className='flex items-center gap-1'>
                              <Input
                                type='number'
                                min={0.01}
                                max={100}
                                step={0.01}
                                className='h-7 w-20'
                                value={row.weight}
                                aria-label={`Weight of ${criterion.name} in ${task.title}`}
                                disabled={disabled || saving}
                                onChange={event =>
                                  setSelection(current => ({
                                    ...current,
                                    [criterion.uuid]: { ...row, weight: event.target.value },
                                  }))
                                }
                              />
                              <span className='text-muted-foreground text-xs'>%</span>
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
        {selected.length === 0 && (
          <p className='text-muted-foreground text-xs'>
            With no criteria selected the task is marked on every criterion of its rubrics, equally.
          </p>
        )}
      </div>

      <div className='flex flex-wrap items-center justify-end gap-2'>
        {!totalOk && <p className='text-destructive text-xs'>Criterion weights must add up to 100%.</p>}
        {!weightOk && <p className='text-destructive text-xs'>Give the task a weight between 0 and 100.</p>}
        <Button type='button' size='sm' disabled={disabled || saving || !component || !totalOk || !weightOk} onClick={() => void save()}>
          {saving ? <Spinner /> : null}
          Save grading
        </Button>
      </div>
    </div>
  );
}
