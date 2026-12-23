'use client';

import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, Plus, SlidersHorizontal, X } from 'lucide-react';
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
  getCourseAssessmentPreviewQueryKey,
  getCourseEvaluationPlanQueryKey,
  getCourseEvaluationQueryKey,
  getCourseLearningOutcomesOptions,
  getLineItemsOptions,
  getLineItemsQueryKey,
  updateLineItemMutation,
} from '@/services/client/@tanstack/react-query.gen';
import type { CourseAssessment, CourseAssessmentLineItem } from '@/services/client/types.gen';
import { type EvaluationRubric, useCourseEvaluation } from './course-evaluation-section';

export type GradableTask = {
  kind: 'Quiz' | 'Assignment';
  uuid: string;
  lessonUuid: string;
  title: string;
};

/** A chosen criterion: its rubric, its weight in this task and the rating it must reach here. */
type Selection = Record<string, { rubricUuid: string; weight: string; minimum: string }>;

/** One piece of competency evidence being edited; `criteriaUuid` null means the task's own mark. */
type EvidenceRow = {
  key: string;
  competencyUuid: string;
  criteriaUuid: string | null;
  weight: string;
  final: boolean;
  required: boolean;
  minimum: string;
};

/**
 * Shares 100% out among the chosen criteria in proportion to their master weights (equally when none
 * has one), to two decimals, the last one taking the remainder.
 */
function shareWeights(chosen: { uuid: string; master: number | null }[]): Record<string, string> {
  const total = chosen.reduce((sum, item) => sum + (item.master ?? 1), 0);
  let assigned = 0;
  return Object.fromEntries(
    chosen.map((item, index) => {
      const last = index === chosen.length - 1;
      const share = last ? Math.round((100 - assigned) * 100) / 100 : Math.round(((item.master ?? 1) / (total || 1)) * 10000) / 100;
      assigned += share;
      return [item.uuid, String(share)];
    })
  );
}

const TASK_MARK = '__task__';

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
        }${existing.item.evidence?.length ? ` · ${existing.item.evidence.length} evidence` : ''}${
          existing.item.mandatory_pass
            ? ` · must pass${existing.item.pass_mark_percentage != null ? ` ≥${existing.item.pass_mark_percentage}%` : ''}`
            : ''
        }${existing.item.formative ? ' · formative' : ''}${existing.item.required === false ? ' · optional' : ''}${
          existing.item.final_assessment ? ' · final' : ''
        }${existing.item.academic_only ? ' · academic only' : ''}`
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
              client.invalidateQueries({ queryKey: getCourseEvaluationQueryKey({ path: { courseUuid } }) }),
              client.invalidateQueries({ queryKey: getCourseAssessmentPreviewQueryKey({ path: { courseUuid } }) }),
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
  // The master rubrics with their criteria, levels and competency links: one request for every task.
  const master = useCourseEvaluation(courseUuid);
  const rubrics: EvaluationRubric[] = master.rubrics;
  const criterionOf = (uuid: string) => rubrics.flatMap(rubric => rubric.criteria).find(criterion => criterion.uuid === uuid);

  const [componentUuid, setComponentUuid] = useState(existing?.component.uuid ?? components[0]?.uuid ?? '');
  const [weight, setWeight] = useState(
    existing?.item.weight_percentage != null ? String(existing.item.weight_percentage) : ''
  );
  const [mustPass, setMustPass] = useState(Boolean(existing?.item.mandatory_pass));
  const [passMark, setPassMark] = useState(
    existing?.item.pass_mark_percentage != null ? String(existing.item.pass_mark_percentage) : ''
  );
  const passMarkOk = passMark.trim() === '' || (Number(passMark) >= 0 && Number(passMark) <= 100);
  // How the task counts (the studio's classification): practice or graded, required or optional, final
  // evidence, retakes, academic only (no evidence, with a reason), cumulative (earlier outcomes, with a reason).
  const [formative, setFormative] = useState(Boolean(existing?.item.formative));
  const [required, setRequired] = useState(existing ? existing.item.required !== false : true);
  const [finalAssessment, setFinalAssessment] = useState(Boolean(existing?.item.final_assessment));
  const [allowReassessment, setAllowReassessment] = useState(existing ? existing.item.allow_reassessment !== false : true);
  const [academicOnly, setAcademicOnly] = useState(Boolean(existing?.item.academic_only));
  const [academicOnlyReason, setAcademicOnlyReason] = useState(existing?.item.academic_only_reason ?? '');
  const [cumulative, setCumulative] = useState(Boolean(existing?.item.cumulative));
  const [cumulativeReason, setCumulativeReason] = useState(existing?.item.cumulative_reason ?? '');
  const [cumulativeOutcomes, setCumulativeOutcomes] = useState<string[]>(existing?.item.cumulative_outcome_uuids ?? []);
  const [deliveryContext, setDeliveryContext] = useState<'independent' | 'class'>(
    existing?.item.delivery_context === 'class' ? 'class' : 'independent'
  );
  const [expectedMinutes, setExpectedMinutes] = useState(
    existing?.item.expected_minutes != null ? String(existing.item.expected_minutes) : ''
  );
  const minutesOk = expectedMinutes.trim() === '' || (Number(expectedMinutes) >= 1 && Number(expectedMinutes) <= 1440);
  const classificationProblem = formative && mustPass
    ? 'A formative task is practice only; it cannot be a must-pass task.'
    : mustPass && !required
      ? 'A must-pass task is required to complete the course; it cannot be optional.'
      : academicOnly && academicOnlyReason.trim() === ''
        ? 'Say why this task gives no competency evidence.'
        : cumulative && (cumulativeReason.trim() === '' || cumulativeOutcomes.length === 0)
          ? 'A cumulative task needs a reason and the earlier outcomes it assesses.'
          : !minutesOk
            ? 'Expected minutes must be between 1 and 1440.'
            : null;
  const [selection, setSelection] = useState<Selection>(() =>
    Object.fromEntries(
      (existing?.item.criteria ?? []).flatMap(row =>
        row.criteria_uuid && row.rubric_uuid
          ? [
              [
                row.criteria_uuid,
                {
                  rubricUuid: row.rubric_uuid,
                  weight: String(row.weight_percentage ?? ''),
                  minimum: row.minimum_level_order != null ? String(row.minimum_level_order) : 'none',
                },
              ],
            ]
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

  // The course's competencies, the targets of the task's evidence.
  const outcomesQuery = useQuery({
    ...getCourseLearningOutcomesOptions({ path: { uuid: courseUuid } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
  });
  const competencies = useMemo(
    () =>
      (outcomesQuery.data?.data?.competencies ?? []).flatMap(competency =>
        competency.uuid && competency.name
          ? [
              {
                uuid: competency.uuid,
                name: competency.name,
                label: `${competency.code ? `${competency.code} ` : ''}${competency.name}`,
                threshold: competency.attainment_threshold_percentage ?? 70,
                outcomeUuids: competency.outcome_uuids ?? [],
              },
            ]
          : []
      ),
    [outcomesQuery.data]
  );
  const outcomeCodes = useMemo(
    () => new Map((outcomesQuery.data?.data?.outcomes ?? []).map(outcome => [outcome.uuid ?? '', outcome.code ?? ''])),
    [outcomesQuery.data]
  );
  const [evidence, setEvidence] = useState<EvidenceRow[]>(() =>
    (existing?.item.evidence ?? []).flatMap(row =>
      row.competency_uuid
        ? [
            {
              key: crypto.randomUUID(),
              competencyUuid: row.competency_uuid,
              criteriaUuid: row.criteria_uuid ?? null,
              weight: String(row.evidence_weight ?? 1),
              final: Boolean(row.counts_as_final),
              required: Boolean(row.required),
              minimum: row.minimum_percentage != null ? String(row.minimum_percentage) : '',
            },
          ]
        : []
    )
  );
  // Evidence may come from the task's own mark or from a criterion it is marked on.
  const sources = useMemo(
    () =>
      rubrics.flatMap(rubric =>
        rubric.criteria
          .filter(criterion => selected.length === 0 || selection[criterion.uuid])
          .map(criterion => ({ uuid: criterion.uuid, label: `${criterion.name} · ${rubric.title}` }))
      ),
    [rubrics, selection, selected.length]
  );
  const evidenceProblem = (() => {
    const seen = new Set<string>();
    for (const row of evidence) {
      if (!row.competencyUuid) return 'Choose a competency for every evidence row.';
      if (!(Number(row.weight) > 0)) return 'Give every evidence row a positive weight.';
      if (row.minimum.trim() !== '' && !(Number(row.minimum) >= 0 && Number(row.minimum) <= 100)) {
        return 'A source minimum must be between 0 and 100.';
      }
      if (row.criteriaUuid && !sources.some(source => source.uuid === row.criteriaUuid)) {
        return 'An evidence row points at a criterion this task is no longer marked on.';
      }
      const key = `${row.competencyUuid}|${row.criteriaUuid ?? ''}`;
      if (seen.has(key)) return 'Each criterion, or the task mark, can feed a competency once.';
      seen.add(key);
    }
    return null;
  })();
  const patchEvidence = (key: string, change: Partial<EvidenceRow>) =>
    setEvidence(current => current.map(row => (row.key === key ? { ...row, ...change } : row)));

  const create = useMutation(createLineItemMutation());
  const update = useMutation(updateLineItemMutation());
  const remove = useMutation(deleteLineItemMutation());
  const saving = create.isPending || update.isPending || remove.isPending;

  /**
   * Ticking a criterion shares the weights out again from the master weights, takes the master's
   * minimum, and adds one evidence row per competency the criterion is linked to; unticking removes
   * the rows that came from it. Rows can still be edited afterwards.
   */
  const toggle = (rubricUuid: string, criteriaUuid: string) => {
    const criterion = criterionOf(criteriaUuid);
    const adding = !selection[criteriaUuid];
    const next: Selection = { ...selection };
    if (adding) {
      next[criteriaUuid] = {
        rubricUuid,
        weight: '',
        minimum: criterion?.minimumLevelOrder != null ? String(criterion.minimumLevelOrder) : 'none',
      };
    } else {
      delete next[criteriaUuid];
    }
    const shares = shareWeights(
      Object.keys(next).map(uuid => ({ uuid, master: criterionOf(uuid)?.weightPercentage ?? null }))
    );
    for (const uuid of Object.keys(next)) {
      const row = next[uuid];
      if (row) next[uuid] = { ...row, weight: shares[uuid] ?? row.weight };
    }
    setSelection(next);
    if (adding && criterion) {
      setEvidence(current => [
        ...current,
        ...criterion.links
          .filter(link => !current.some(row => row.competencyUuid === link.competencyUuid && row.criteriaUuid === criteriaUuid))
          .map(link => ({
            key: crypto.randomUUID(),
            competencyUuid: link.competencyUuid,
            criteriaUuid,
            weight: String(link.evidenceWeight),
            final: false,
            required: link.required,
            minimum: link.minimumPercentage != null ? String(link.minimumPercentage) : '',
          })),
      ]);
    } else if (!adding) {
      setEvidence(current => current.filter(row => row.criteriaUuid !== criteriaUuid));
    }
  };
  // What the chosen criteria give evidence for, as the match the prototype shows while you tick.
  const match = useMemo(() => {
    const competencyUuids = [...new Set(evidence.map(row => row.competencyUuid).filter(Boolean))];
    const covered = competencies.filter(competency => competencyUuids.includes(competency.uuid));
    const outcomes = [...new Set(covered.flatMap(competency => competency.outcomeUuids))]
      .map(uuid => outcomeCodes.get(uuid))
      .filter(Boolean);
    const unlinked = selected
      .map(([uuid]) => criterionOf(uuid))
      .filter(criterion => criterion && !evidence.some(row => row.criteriaUuid === criterion.uuid))
      .map(criterion => criterion?.name ?? '');
    return { covered, outcomes, unlinked };
    // criterionOf reads `rubrics`, which is in the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evidence, competencies, outcomeCodes, selected, rubrics]);

  const save = async () => {
    if (!component || !totalOk || !weightOk || !passMarkOk || evidenceProblem || classificationProblem) return;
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
      mandatory_pass: mustPass,
      pass_mark_percentage: passMark.trim() === '' ? undefined : Number(passMark),
      formative,
      required,
      final_assessment: finalAssessment,
      allow_reassessment: allowReassessment,
      academic_only: academicOnly,
      academic_only_reason: academicOnly ? academicOnlyReason.trim() : undefined,
      cumulative,
      cumulative_reason: cumulative ? cumulativeReason.trim() : undefined,
      cumulative_outcome_uuids: cumulative ? cumulativeOutcomes : [],
      delivery_context: deliveryContext,
      expected_minutes: expectedMinutes.trim() === '' ? undefined : Number(expectedMinutes),
      criteria: selected.map(([criteriaUuid, row], index) => ({
        rubric_uuid: row.rubricUuid,
        criteria_uuid: criteriaUuid,
        weight_percentage: Number(row.weight),
        minimum_level_order: row.minimum === 'none' || row.minimum === '' ? undefined : Number(row.minimum),
        display_order: index + 1,
      })),
      evidence: (academicOnly ? [] : evidence).map(row => ({
        competency_uuid: row.competencyUuid,
        criteria_uuid: row.criteriaUuid ?? undefined,
        evidence_weight: Number(row.weight),
        counts_as_final: row.final,
        required: row.required,
        minimum_percentage: row.minimum.trim() === '' ? undefined : Number(row.minimum),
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

      <div className='flex flex-wrap items-end gap-3'>
        <label className='flex items-center gap-2 text-sm'>
          <Checkbox
            checked={mustPass}
            disabled={disabled || saving}
            aria-label={`${task.title} must be passed`}
            onCheckedChange={checked => setMustPass(checked === true)}
          />
          Must pass
        </label>
        {mustPass && (
          <div className='space-y-1'>
            <p className='text-muted-foreground text-xs font-medium'>Task pass mark (%)</p>
            <div className='flex items-center gap-1'>
              <Input
                type='number'
                min={0}
                max={100}
                step={1}
                className='h-8 w-28'
                placeholder='Course pass mark'
                value={passMark}
                aria-label={`Pass mark for ${task.title}`}
                aria-invalid={!passMarkOk}
                disabled={disabled || saving}
                onChange={event => setPassMark(event.target.value)}
              />
              <span className='text-muted-foreground text-sm'>%</span>
            </div>
          </div>
        )}
        {mustPass && (
          <p className='text-muted-foreground text-xs'>
            Below the pass mark the course policy decides: block the result, or count the task as zero.
          </p>
        )}
      </div>

      <div className='space-y-2 rounded-md border p-3'>
        <p className='text-muted-foreground text-xs font-medium'>How it counts</p>
        <div className='grid gap-x-6 gap-y-2 sm:grid-cols-2'>
          <label className='flex items-start gap-2 text-sm'>
            <Checkbox
              className='mt-0.5'
              checked={formative}
              disabled={disabled || saving}
              aria-label={`${task.title} is formative`}
              onCheckedChange={checked => setFormative(checked === true)}
            />
            <span>
              Formative (practice only)
              <span className='text-muted-foreground block text-xs'>No weight; no part in the grade or in progress.</span>
            </span>
          </label>
          <label className='flex items-start gap-2 text-sm'>
            <Checkbox
              className='mt-0.5'
              checked={required}
              disabled={disabled || saving}
              aria-label={`${task.title} is required`}
              onCheckedChange={checked => setRequired(checked === true)}
            />
            <span>
              Required to complete the course
              <span className='text-muted-foreground block text-xs'>Optional work with no score follows the policy: left out, or zero.</span>
            </span>
          </label>
          <label className='flex items-start gap-2 text-sm'>
            <Checkbox
              className='mt-0.5'
              checked={finalAssessment}
              disabled={disabled || saving}
              aria-label={`${task.title} is a final assessment`}
              onCheckedChange={checked => setFinalAssessment(checked === true)}
            />
            <span>
              Final assessment
              <span className='text-muted-foreground block text-xs'>Every piece of evidence it gives counts as final evidence.</span>
            </span>
          </label>
          <label className='flex items-start gap-2 text-sm'>
            <Checkbox
              className='mt-0.5'
              checked={allowReassessment}
              disabled={disabled || saving}
              aria-label={`${task.title} may be retaken`}
              onCheckedChange={checked => setAllowReassessment(checked === true)}
            />
            <span>
              May be retaken
              <span className='text-muted-foreground block text-xs'>Unticked, a second grade is refused.</span>
            </span>
          </label>
          <label className='flex items-start gap-2 text-sm'>
            <Checkbox
              className='mt-0.5'
              checked={academicOnly}
              disabled={disabled || saving}
              aria-label={`${task.title} is academic only`}
              onCheckedChange={checked => setAcademicOnly(checked === true)}
            />
            <span>
              Academic only
              <span className='text-muted-foreground block text-xs'>Counts for the grade; gives no competency evidence.</span>
            </span>
          </label>
          <label className='flex items-start gap-2 text-sm'>
            <Checkbox
              className='mt-0.5'
              checked={cumulative}
              disabled={disabled || saving}
              aria-label={`${task.title} is cumulative`}
              onCheckedChange={checked => setCumulative(checked === true)}
            />
            <span>
              Cumulative
              <span className='text-muted-foreground block text-xs'>Also assesses outcomes of earlier lessons.</span>
            </span>
          </label>
        </div>
        {academicOnly && (
          <Input
            className='h-8'
            placeholder='Why this task gives no competency evidence'
            value={academicOnlyReason}
            aria-label={`Why ${task.title} is academic only`}
            disabled={disabled || saving}
            onChange={event => setAcademicOnlyReason(event.target.value)}
          />
        )}
        {cumulative && (
          <div className='space-y-2'>
            <Input
              className='h-8'
              placeholder='Why this task reaches back to earlier lessons'
              value={cumulativeReason}
              aria-label={`Why ${task.title} is cumulative`}
              disabled={disabled || saving}
              onChange={event => setCumulativeReason(event.target.value)}
            />
            <div className='flex flex-wrap gap-x-4 gap-y-1'>
              {(outcomesQuery.data?.data?.outcomes ?? []).flatMap(outcome =>
                outcome.uuid
                  ? [
                      <label key={outcome.uuid} className='flex items-center gap-2 text-xs'>
                        <Checkbox
                          checked={cumulativeOutcomes.includes(outcome.uuid)}
                          disabled={disabled || saving}
                          aria-label={`${task.title} assesses ${outcome.code ?? 'outcome'}`}
                          onCheckedChange={checked =>
                            setCumulativeOutcomes(current =>
                              checked === true
                                ? [...new Set([...current, outcome.uuid as string])]
                                : current.filter(uuid => uuid !== outcome.uuid)
                            )
                          }
                        />
                        <span className='font-mono'>{outcome.code}</span>
                        <span className='text-muted-foreground max-w-64 truncate'>{outcome.description}</span>
                      </label>,
                    ]
                  : []
              )}
              {(outcomesQuery.data?.data?.outcomes ?? []).length === 0 && (
                <p className='text-muted-foreground text-xs'>No outcomes yet; add them in the Outcomes step.</p>
              )}
            </div>
          </div>
        )}
        <div className='flex flex-wrap items-end gap-3'>
          <div className='space-y-1'>
            <p className='text-muted-foreground text-xs font-medium'>Where it happens</p>
            <Select value={deliveryContext} onValueChange={value => setDeliveryContext(value === 'class' ? 'class' : 'independent')}>
              <SelectTrigger className='h-8 w-56' aria-label={`Where ${task.title} happens`} disabled={disabled || saving}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='independent'>Independent (learner's own time)</SelectItem>
                <SelectItem value='class'>In class (a planned session)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className='space-y-1'>
            <p className='text-muted-foreground text-xs font-medium'>Expected minutes</p>
            <Input
              type='number'
              min={1}
              max={1440}
              step={1}
              className='h-8 w-28'
              placeholder='e.g. 45'
              value={expectedMinutes}
              aria-label={`Expected minutes for ${task.title}`}
              aria-invalid={!minutesOk}
              disabled={disabled || saving}
              onChange={event => setExpectedMinutes(event.target.value)}
            />
          </div>
        </div>
        {classificationProblem && <p className='text-destructive text-xs'>{classificationProblem}</p>}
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
                  <span className='text-muted-foreground font-normal'> v{rubric.versionNumber}</span>
                </p>
                {rubric.criteria.length === 0 ? (
                  <p className='text-muted-foreground text-xs'>This rubric has no criteria yet.</p>
                ) : (
                  <ul className='grid gap-1'>
                    {rubric.criteria.map(criterion => {
                      const row = selection[criterion.uuid];
                      return (
                        <li key={criterion.uuid} className='flex items-start gap-2 rounded-md border px-2 py-1.5'>
                          <Checkbox
                            className='mt-0.5'
                            checked={Boolean(row)}
                            disabled={disabled || saving}
                            aria-label={`Mark ${task.title} on ${criterion.name}`}
                            onCheckedChange={() => toggle(rubric.uuid, criterion.uuid)}
                          />
                          <span className='min-w-0 flex-1'>
                            <span className='block truncate text-sm'>
                              <span className='text-muted-foreground mr-1 font-mono text-xs'>{criterion.code}</span>
                              {criterion.name}
                            </span>
                            <span className='text-muted-foreground block text-xs'>
                              {criterion.links.length
                                ? `Shows ${criterion.links.map(link => link.competencyName).join(', ')}`
                                : 'No competency linked yet'}
                            </span>
                          </span>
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
                              <Select
                                value={row.minimum || 'none'}
                                disabled={disabled || saving}
                                onValueChange={value =>
                                  setSelection(current => ({ ...current, [criterion.uuid]: { ...row, minimum: value } }))
                                }
                              >
                                <SelectTrigger className='h-7 w-24' aria-label={`Minimum rating for ${criterion.name} in ${task.title}`}>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value='none'>No min</SelectItem>
                                  {rubric.levels.map(level => (
                                    <SelectItem key={level.uuid} value={String(level.levelOrder)}>
                                      At least {level.name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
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
        {selected.length > 0 && (
          <div className='bg-muted/40 rounded-md border px-3 py-2 text-xs'>
            <p>
              <b>Competencies:</b>{' '}
              {match.covered.length ? match.covered.map(competency => competency.label).join(', ') : 'none yet'}
              {' · '}
              <b>Outcomes:</b> {match.outcomes.length ? match.outcomes.join(', ') : 'none yet'}
            </p>
            {match.unlinked.length > 0 && (
              <p className='text-warning mt-1'>
                {match.unlinked.join(', ')} count{match.unlinked.length === 1 ? 's' : ''} towards the grade but give
                {match.unlinked.length === 1 ? 's' : ''} no competency evidence. Link {match.unlinked.length === 1 ? 'it' : 'them'} on
                the Evaluation step if {match.unlinked.length === 1 ? 'it' : 'they'} should.
              </p>
            )}
          </div>
        )}
        {selected.length === 0 && (
          <p className='text-muted-foreground text-xs'>
            With no criteria selected the task is marked on every criterion of its rubrics, equally.
          </p>
        )}
      </div>

      <div className='space-y-2'>
        <div className='flex flex-wrap items-baseline justify-between gap-2'>
          <p className='text-muted-foreground text-xs font-medium'>Competency evidence this task produces</p>
          <Button
            type='button'
            variant='outline'
            size='sm'
            className='h-7'
            disabled={disabled || saving || competencies.length === 0}
            onClick={() =>
              setEvidence(current => [
                ...current,
                { key: crypto.randomUUID(), competencyUuid: competencies[0]?.uuid ?? '', criteriaUuid: null, weight: '1', final: false, required: false, minimum: '' },
              ])
            }
          >
            <Plus className='h-3.5 w-3.5' />
            Add evidence
          </Button>
        </div>
        {outcomesQuery.isLoading ? (
          <Skeleton className='h-8 w-full' />
        ) : competencies.length === 0 ? (
          <p className='text-muted-foreground text-sm'>No competencies yet: add them under the learning outcomes on step 3.</p>
        ) : evidence.length === 0 ? (
          <p className='text-muted-foreground text-xs'>
            Nothing mapped: this task counts for the course grade only, not for any competency. Ticking a
            criterion above adds the competencies it is linked to.
          </p>
        ) : (
          <ul className='space-y-1.5'>
            {evidence.map(row => (
              <li key={row.key} className='grid items-center gap-1.5 rounded-md border px-2 py-1.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_5rem_5.5rem_auto_auto_auto]'>
                <Select value={row.competencyUuid} disabled={disabled || saving} onValueChange={value => patchEvidence(row.key, { competencyUuid: value })}>
                  <SelectTrigger className='h-8 w-full' aria-label='Competency the evidence counts for'>
                    <SelectValue placeholder='Competency…' />
                  </SelectTrigger>
                  <SelectContent>
                    {competencies.map(competency => (
                      <SelectItem key={competency.uuid} value={competency.uuid}>
                        {competency.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={row.criteriaUuid ?? TASK_MARK}
                  disabled={disabled || saving}
                  onValueChange={value => patchEvidence(row.key, { criteriaUuid: value === TASK_MARK ? null : value })}
                >
                  <SelectTrigger className='h-8 w-full' aria-label='Source of the evidence'>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={TASK_MARK}>The task&apos;s own mark</SelectItem>
                    {sources.map(source => (
                      <SelectItem key={source.uuid} value={source.uuid}>
                        {source.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className='flex items-center gap-1'>
                  <Input
                    type='number'
                    min={0.01}
                    step={0.01}
                    className='h-8'
                    value={row.weight}
                    aria-label='Evidence weight'
                    disabled={disabled || saving}
                    onChange={event => patchEvidence(row.key, { weight: event.target.value })}
                  />
                  <span className='text-muted-foreground text-xs'>×</span>
                </span>
                <span className='flex items-center gap-1'>
                  <Input
                    type='number'
                    min={0}
                    max={100}
                    className='h-8'
                    placeholder={String(competencies.find(c => c.uuid === row.competencyUuid)?.threshold ?? '')}
                    value={row.minimum}
                    aria-label='Source minimum percentage; empty inherits the competency threshold'
                    disabled={disabled || saving}
                    onChange={event => patchEvidence(row.key, { minimum: event.target.value })}
                  />
                  <span className='text-muted-foreground text-xs'>%</span>
                </span>
                <label className='flex items-center gap-1.5 text-xs'>
                  <Checkbox
                    checked={row.required}
                    disabled={disabled || saving}
                    aria-label='Required source'
                    onCheckedChange={checked => patchEvidence(row.key, { required: checked === true })}
                  />
                  Required
                </label>
                <label className='flex items-center gap-1.5 text-xs'>
                  <Checkbox
                    checked={row.final}
                    disabled={disabled || saving}
                    aria-label='Final assessment evidence'
                    onCheckedChange={checked => patchEvidence(row.key, { final: checked === true })}
                  />
                  Final
                </label>
                <Button
                  type='button'
                  variant='ghost'
                  size='icon'
                  className='h-7 w-7'
                  aria-label='Remove this evidence row'
                  disabled={disabled || saving}
                  onClick={() => setEvidence(current => current.filter(item => item.key !== row.key))}
                >
                  <X className='h-3.5 w-3.5' />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className='flex flex-wrap items-center justify-end gap-2'>
        {!totalOk && <p className='text-destructive text-xs'>Criterion weights must add up to 100%.</p>}
        {!weightOk && <p className='text-destructive text-xs'>Give the task a weight between 0 and 100.</p>}
        {!passMarkOk && <p className='text-destructive text-xs'>The task pass mark must be between 0 and 100.</p>}
        {evidenceProblem && <p className='text-destructive text-xs'>{evidenceProblem}</p>}
        <Button type='button' size='sm' disabled={disabled || saving || !component || !totalOk || !weightOk || !passMarkOk || Boolean(evidenceProblem) || Boolean(classificationProblem)} onClick={() => void save()}>
          {saving ? <Spinner /> : null}
          Save grading
        </Button>
      </div>
    </div>
  );
}
