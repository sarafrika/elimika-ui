'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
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
  getCourseAssessmentPreviewQueryKey,
  getCourseEvaluationPlanQueryKey,
  getCourseEvaluationQueryKey,
  getCourseLearningOutcomesOptions,
  getLineItemsQueryKey,
  listCourseTasksQueryKey,
  searchQuizzesOptions,
  updateLineItemMutation,
} from '@/services/client/@tanstack/react-query.gen';
import type { CourseAssessmentLineItem, CourseTask } from '@/services/client/types.gen';
import { type EvaluationRubric, useCourseEvaluation } from './course-evaluation-section';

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

/**
 * The task's instrument and evidence, as the studio's "Rubric or quiz" and "Evidence" tabs: the
 * criteria it is marked on, picked from the master rubrics with weights and minimum ratings (or the
 * quiz it uses), and the competency evidence each source gives. One form backs both tabs, so the
 * selection and its evidence are saved together on the task's line item.
 */
export function CourseTaskInstrumentForm({
  courseUuid,
  task,
  item,
  section,
  disabled,
  onSaved,
}: {
  courseUuid: string;
  task: CourseTask;
  item: CourseAssessmentLineItem;
  section: 'rubric' | 'evidence';
  disabled?: boolean;
  onSaved?: () => void;
}) {
  const client = useQueryClient();
  const componentUuid = item.course_assessment_uuid ?? task.component_uuid ?? '';
  const master = useCourseEvaluation(courseUuid);
  const rubrics: EvaluationRubric[] = master.rubrics;
  const criterionOf = (uuid: string) => rubrics.flatMap(rubric => rubric.criteria).find(criterion => criterion.uuid === uuid);
  const isQuiz = task.kind === 'quiz';

  const [quizUuid, setQuizUuid] = useState(item.quiz_uuid ?? '');
  const quizzes = useQuery({
    ...searchQuizzesOptions({ query: { searchParams: { lesson_uuid_eq: task.lesson_uuid ?? '' }, pageable: {} } }),
    enabled: isQuiz && Boolean(task.lesson_uuid),
    staleTime: STALE_TIMES.entity,
  });
  const lessonQuizzes = useMemo(() => {
    const data = quizzes.data?.data;
    const rows = data && typeof data === 'object' && 'content' in data && Array.isArray(data.content) ? data.content : Array.isArray(data) ? data : [];
    return (rows as { uuid?: string; title?: string }[]).flatMap(quiz => (quiz.uuid ? [{ uuid: quiz.uuid, title: quiz.title ?? 'Quiz' }] : []));
  }, [quizzes.data]);

  const [selection, setSelection] = useState<Selection>(() =>
    Object.fromEntries(
      (item.criteria ?? []).flatMap(row =>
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
  const selected = Object.entries(selection);
  const total = selected.reduce((sum, [, row]) => sum + (Number(row.weight) || 0), 0);
  const totalOk = selected.length === 0 || Math.abs(total - 100) < 0.005;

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
    (item.evidence ?? []).flatMap(row =>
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

  const update = useMutation(updateLineItemMutation());
  const saving = update.isPending;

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
    const shares = shareWeights(Object.keys(next).map(uuid => ({ uuid, master: criterionOf(uuid)?.weightPercentage ?? null })));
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
  // What the chosen criteria give evidence for: the match the studio shows while you tick.
  const match = useMemo(() => {
    const competencyUuids = [...new Set(evidence.map(row => row.competencyUuid).filter(Boolean))];
    const covered = competencies.filter(competency => competencyUuids.includes(competency.uuid));
    const outcomes = [...new Set(covered.flatMap(competency => competency.outcomeUuids))].map(uuid => outcomeCodes.get(uuid)).filter(Boolean);
    const unlinked = selected
      .map(([uuid]) => criterionOf(uuid))
      .filter(criterion => criterion && !evidence.some(row => row.criteriaUuid === criterion.uuid))
      .map(criterion => criterion?.name ?? '');
    return { covered, outcomes, unlinked };
    // criterionOf reads `rubrics`, which is in the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evidence, competencies, outcomeCodes, selected, rubrics]);

  const save = async () => {
    if (!item.uuid || !componentUuid || !totalOk || evidenceProblem) return;
    const rubricUuids = [...new Set(selected.map(([, row]) => row.rubricUuid))];
    const academicOnly = Boolean(item.academic_only);
    // The line item update replaces the links as sent and nulls the bindings it does not see, so every
    // detail the task already has travels with the selection.
    const body = {
      course_assessment_uuid: componentUuid,
      title: item.title,
      description: item.description,
      item_type: item.item_type,
      quiz_uuid: isQuiz ? quizUuid || undefined : (item.quiz_uuid ?? undefined),
      assignment_uuid: item.assignment_uuid ?? undefined,
      lesson_uuid: item.lesson_uuid ?? undefined,
      max_score: item.max_score ?? 100,
      weight_percentage: item.weight_percentage ?? undefined,
      display_order: item.display_order ?? 1,
      active: true,
      rubric_uuids: rubricUuids.length ? rubricUuids : (item.rubric_uuids ?? []),
      mandatory_pass: Boolean(item.mandatory_pass),
      pass_mark_percentage: item.pass_mark_percentage ?? undefined,
      formative: Boolean(item.formative),
      required: item.required !== false,
      final_assessment: Boolean(item.final_assessment),
      allow_reassessment: item.allow_reassessment !== false,
      academic_only: academicOnly,
      academic_only_reason: item.academic_only_reason ?? undefined,
      cumulative: Boolean(item.cumulative),
      cumulative_reason: item.cumulative_reason ?? undefined,
      cumulative_outcome_uuids: item.cumulative_outcome_uuids ?? [],
      delivery_context: item.delivery_context ?? 'independent',
      expected_minutes: item.expected_minutes ?? undefined,
      instructions: item.instructions ?? undefined,
      submission_type: item.submission_type ?? undefined,
      resources: item.resources ?? undefined,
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
    try {
      const response = await update.mutateAsync({
        path: { courseUuid, assessmentUuid: componentUuid, lineItemUuid: item.uuid },
        body,
      });
      if (response.error || response.success === false) throw new Error(getErrorMessage(response, 'Could not save the task.'));
      toast.success(isQuiz ? 'Quiz and evidence saved.' : 'Criteria and evidence saved.');
      await Promise.all([
        client.invalidateQueries({ queryKey: getLineItemsQueryKey({ path: { courseUuid, assessmentUuid: componentUuid } }) }),
        client.invalidateQueries({ queryKey: listCourseTasksQueryKey({ path: { courseUuid } }) }),
        client.invalidateQueries({ queryKey: getCourseEvaluationPlanQueryKey({ path: { courseUuid } }) }),
        client.invalidateQueries({ queryKey: getCourseEvaluationQueryKey({ path: { courseUuid } }) }),
        client.invalidateQueries({ queryKey: getCourseAssessmentPreviewQueryKey({ path: { courseUuid } }) }),
      ]);
      onSaved?.();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not save the task.'));
    }
  };

  const criteriaSection = (
    <div className='space-y-2' hidden={section !== 'rubric'}>
      {isQuiz ? (
        <div className='space-y-2'>
          <p className='text-muted-foreground text-xs font-medium'>Quiz this task is marked with</p>
          {quizzes.isLoading ? (
            <Skeleton className='h-9 w-full max-w-md' />
          ) : lessonQuizzes.length === 0 ? (
            <p className='text-muted-foreground text-sm'>
              This lesson has no quiz yet. Build one in the Lessons step, then choose it here.
            </p>
          ) : (
            <Select value={quizUuid} disabled={disabled || saving} onValueChange={setQuizUuid}>
              <SelectTrigger className='w-full max-w-md' aria-label='Quiz for this task'>
                <SelectValue placeholder='Choose a quiz…' />
              </SelectTrigger>
              <SelectContent>
                {lessonQuizzes.map(quiz => (
                  <SelectItem key={quiz.uuid} value={quiz.uuid}>
                    {quiz.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <p className='text-muted-foreground text-xs'>A quiz task is marked by its questions; its evidence comes from the task&apos;s own mark.</p>
        </div>
      ) : (
        <>
          <div className='flex flex-wrap items-baseline justify-between gap-2'>
            <p className='text-sm font-medium'>Choose criteria from the master rubrics</p>
            {selected.length > 0 && <Badge variant={totalOk ? 'secondary' : 'destructive'}>Total {Math.round(total * 100) / 100}%</Badge>}
          </div>
          <p className='text-muted-foreground text-xs'>
            Tick one, some or all. Weights share out to 100% as you tick; change them if you need to. Competencies and outcomes are matched for you.
          </p>
          {master.query.isLoading ? (
            <Skeleton className='h-16 w-full' />
          ) : rubrics.length === 0 ? (
            <p className='text-muted-foreground text-sm'>No master rubric yet: build one in the Evaluation step first.</p>
          ) : (
            <div className='space-y-3'>
              {rubrics.map(rubric => (
                <fieldset key={rubric.uuid} className='space-y-1 rounded-md border p-2'>
                  <legend className='px-1 text-sm font-medium'>
                    {rubric.title}
                    <span className='text-muted-foreground font-normal'> v{rubric.versionNumber}</span>
                  </legend>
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
                                {criterion.links.length ? `Shows ${criterion.links.map(link => link.competencyName).join(', ')}` : 'No competency linked yet'}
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
                                  onChange={event => setSelection(current => ({ ...current, [criterion.uuid]: { ...row, weight: event.target.value } }))}
                                />
                                <span className='text-muted-foreground text-xs'>%</span>
                                <Select
                                  value={row.minimum || 'none'}
                                  disabled={disabled || saving}
                                  onValueChange={value => setSelection(current => ({ ...current, [criterion.uuid]: { ...row, minimum: value } }))}
                                >
                                  <SelectTrigger className='h-7 w-28' aria-label={`Minimum rating for ${criterion.name} in ${task.title}`}>
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value='none'>No minimum</SelectItem>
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
                </fieldset>
              ))}
            </div>
          )}
          {selected.length > 0 && (
            <div className='bg-muted/40 rounded-md border px-3 py-2 text-xs' role='status'>
              <p>
                <b>{selected.length} {selected.length === 1 ? 'criterion' : 'criteria'}</b>
                {' · '}
                <b>Competencies:</b> {match.covered.length ? match.covered.map(competency => competency.label).join(', ') : 'none yet'}
                {' · '}
                <b>Outcomes:</b> {match.outcomes.length ? match.outcomes.join(', ') : 'none yet'}
              </p>
              {match.unlinked.length > 0 && (
                <p className='mt-1'>
                  {match.unlinked.join(', ')} count{match.unlinked.length === 1 ? 's' : ''} towards the grade but give
                  {match.unlinked.length === 1 ? 's' : ''} no competency evidence. Link {match.unlinked.length === 1 ? 'it' : 'them'} on the
                  Evaluation step if {match.unlinked.length === 1 ? 'it' : 'they'} should.
                </p>
              )}
            </div>
          )}
          {selected.length === 0 && (
            <p className='text-muted-foreground text-xs'>With no criteria chosen the task is marked on every criterion of its rubrics, equally.</p>
          )}
        </>
      )}
    </div>
  );

  const evidenceSection = (
    <div className='space-y-2' hidden={section !== 'evidence'}>
      <div className='flex flex-wrap items-baseline justify-between gap-2'>
        <div>
          <p className='text-sm font-medium'>Evidence links</p>
          <p className='text-muted-foreground text-xs'>
            Several sources in one task still count as one qualifying task. An empty minimum inherits the competency threshold.
          </p>
        </div>
        <Button
          type='button'
          variant='outline'
          size='sm'
          className='h-7'
          disabled={disabled || saving || competencies.length === 0 || Boolean(item.academic_only)}
          onClick={() =>
            setEvidence(current => [
              ...current,
              { key: crypto.randomUUID(), competencyUuid: competencies[0]?.uuid ?? '', criteriaUuid: null, weight: '1', final: false, required: false, minimum: '' },
            ])
          }
        >
          <Plus className='h-3.5 w-3.5' />
          Link evidence
        </Button>
      </div>
      {item.academic_only ? (
        <p className='text-muted-foreground text-sm'>Academic only: this task gives no competency evidence.</p>
      ) : outcomesQuery.isLoading ? (
        <Skeleton className='h-8 w-full' />
      ) : competencies.length === 0 ? (
        <p className='text-muted-foreground text-sm'>No competencies yet: add them in the Competencies step.</p>
      ) : evidence.length === 0 ? (
        <p className='text-muted-foreground text-xs'>
          No evidence links yet. Ticking a criterion on the Rubric tab adds the competencies it is linked to, or link a source here.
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
                  aria-label='Relative evidence weight'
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
                <Checkbox checked={row.required} disabled={disabled || saving} aria-label='Required source' onCheckedChange={checked => patchEvidence(row.key, { required: checked === true })} />
                Required
              </label>
              <label className='flex items-center gap-1.5 text-xs'>
                <Checkbox checked={row.final} disabled={disabled || saving} aria-label='Final assessment evidence' onCheckedChange={checked => patchEvidence(row.key, { final: checked === true })} />
                Final
              </label>
              <Button
                type='button'
                variant='ghost'
                size='icon'
                className='h-7 w-7'
                aria-label='Remove this evidence row'
                disabled={disabled || saving}
                onClick={() => setEvidence(current => current.filter(entry => entry.key !== row.key))}
              >
                <X className='h-3.5 w-3.5' />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {!item.academic_only && sources.length > 0 && (
        <div className='rounded-md border px-3 py-2 text-xs'>
          <p className='mb-1 font-medium'>Coverage from this task</p>
          <ul className='space-y-0.5'>
            {sources.map(source => {
              const names = evidence
                .filter(row => row.criteriaUuid === source.uuid)
                .map(row => competencies.find(c => c.uuid === row.competencyUuid)?.label)
                .filter(Boolean);
              return (
                <li key={source.uuid}>
                  <span className='font-medium'>{source.label}</span>
                  {': '}
                  {names.length ? names.join(', ') : <span className='text-muted-foreground'>not used as evidence</span>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );

  return (
    <div className='space-y-4'>
      {criteriaSection}
      {evidenceSection}
      <div className='flex flex-wrap items-center justify-end gap-2'>
        {!totalOk && <p className='text-destructive text-xs'>Criterion weights must add up to 100%.</p>}
        {evidenceProblem && <p className='text-destructive text-xs'>{evidenceProblem}</p>}
        <Button type='button' size='sm' disabled={disabled || saving || !totalOk || Boolean(evidenceProblem)} onClick={() => void save()}>
          {saving ? <Spinner /> : null}
          {isQuiz ? 'Save quiz and evidence' : 'Save criteria and evidence'}
        </Button>
      </div>
    </div>
  );
}
