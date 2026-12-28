'use client';

import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2, Plus, Target, Trash2, X } from 'lucide-react';
import { type Ref, type RefObject, useImperativeHandle, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { CompetencyCriteriaSection } from '@/app/dashboard/course-creator/_components/competency-criteria-section';
import { RubricChoices } from '@/app/dashboard/course-creator/_components/evaluation-rubric-picker';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import Spinner from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import type {
  CompetencyEvidenceAggregation,
  CompetencyRulesDraft,
  CourseOutcomeCompetencyDraft,
  CourseOutcomeDraft,
  CourseOutcomesDraft,
  CourseSetupDrafts,
  CourseSetupSectionRef,
  LearningDomain,
} from '@/lib/course-setup';
import {
  competencyEvidenceAggregations,
  DEFAULT_COMPETENCY_RULES,
  LEARNING_DOMAIN_LABELS,
  learningDomains,
} from '@/lib/course-setup';
import { getErrorMessage } from '@/lib/error-utils';
import { STALE_TIMES } from '@/lib/query-client';
import {
  getCourseAssessmentPreviewOptions,
  getCourseAssessmentPreviewQueryKey,
  getCourseCompetencyMatrixOptions,
  getCourseEvaluationOptions,
  getCourseLearningOutcomesOptions,
  getCourseLearningOutcomesQueryKey,
  replaceCourseLearningOutcomesMutation,
  upgradeCourseRubricMutation,
} from '@/services/client/@tanstack/react-query.gen';
import type { CourseCompetencyMatrix, CourseEvaluation, CourseLearningOutcomes } from '@/services/client/types.gen';
import {
  competencyKey,
  outcomeDraftProblem,
  readOutcomeLines,
  writeOutcomeLines,
} from './outcome-text';

const EMPTY: CourseOutcomesDraft = { outcomes: [], competencies: [] };

function toDraft(data: CourseLearningOutcomes | undefined): CourseOutcomesDraft {
  const draft: CourseOutcomesDraft = { outcomes: [], competencies: [] };
  const keyOf = new Map<string, string>();
  for (const outcome of data?.outcomes ?? []) {
    const key = outcome.uuid ?? crypto.randomUUID();
    if (outcome.uuid) keyOf.set(outcome.uuid, key);
    draft.outcomes.push({
      key,
      uuid: outcome.uuid,
      code: outcome.code ?? undefined,
      description: outcome.description ?? '',
      domain: (outcome.learning_domain as LearningDomain | undefined) ?? null,
      conditions: outcome.conditions ?? '',
      standard: outcome.performance_standard ?? '',
    });
  }
  for (const competency of data?.competencies ?? []) {
    if (!competency.name) continue;
    draft.competencies.push({
      key: competency.uuid ?? crypto.randomUUID(),
      uuid: competency.uuid,
      code: competency.code ?? undefined,
      name: competency.name,
      description: competency.description ?? '',
      level: competency.level ?? '',
      outcomeKeys: (competency.outcome_uuids ?? []).flatMap(uuid => {
        const key = keyOf.get(uuid);
        return key ? [key] : [];
      }),
      rubrics: (competency.rubrics ?? []).flatMap(rubric =>
        rubric.uuid
          ? [
              {
                uuid: rubric.uuid,
                title: rubric.title ?? 'Rubric',
                version: rubric.version_number ?? undefined,
                latestUuid: rubric.latest_version_uuid ?? null,
              },
            ]
          : []
      ),
      rules: {
        threshold: competency.attainment_threshold_percentage ?? DEFAULT_COMPETENCY_RULES.threshold,
        minimumTasks: competency.minimum_qualifying_tasks ?? DEFAULT_COMPETENCY_RULES.minimumTasks,
        aggregation: competency.evidence_aggregation ?? DEFAULT_COMPETENCY_RULES.aggregation,
        requiredForCompletion:
          competency.required_for_completion ?? DEFAULT_COMPETENCY_RULES.requiredForCompletion,
        finalEvidenceRequired:
          competency.final_evidence_required ?? DEFAULT_COMPETENCY_RULES.finalEvidenceRequired,
        walletEligible: competency.wallet_eligible ?? DEFAULT_COMPETENCY_RULES.walletEligible,
      },
    });
  }
  return draft;
}

const fromLine = (description: string): CourseOutcomeDraft => ({
  key: crypto.randomUUID(),
  description,
  domain: null,
  conditions: '',
  standard: '',
});

/** CLO-nn for a saved outcome, or its position for one not saved yet. */
const outcomeCode = (outcome: CourseOutcomeDraft, index: number) => outcome.code ?? `CLO-${String(index + 1).padStart(2, '0')}`;
const competencyCode = (competency: CourseOutcomeCompetencyDraft, index: number) =>
  competency.code ?? `CMP-${String(index + 1).padStart(2, '0')}`;

/** Planned coverage of one competency, read from the assessment preview. */
type Coverage = {
  planned: number;
  minimum: number;
  finalMapped: boolean;
  ok: boolean;
  tasks: string[];
};

/**
 * The course's learning outcomes and competencies (`GET/PUT /api/v1/courses/{uuid}/learning-outcomes`).
 * An outcome is the course promise; a competency is the skill evidence is collected for, serving one
 * or more outcomes and linking the rubrics that evidence it. Those rubrics, across every competency,
 * are the course's master rubric: the only ones the course's assessment components can mark against.
 * Both lists are staged with the course form and saved after the course; the outcomes are mirrored
 * into `objectives` so the form's validation and every page that shows the objectives keep working.
 */
export function CourseOutcomesEditor({
  courseUuid = '',
  creatorUuid,
  objectives,
  onObjectivesChange,
  onBlur,
  error,
  saveRef,
  draftsRef,
  isSaving = false,
  mode = 'all',
}: {
  courseUuid?: string;
  creatorUuid?: string;
  objectives: string;
  onObjectivesChange: (value: string) => void;
  onBlur: () => void;
  error?: string;
  saveRef?: Ref<CourseSetupSectionRef>;
  draftsRef?: RefObject<CourseSetupDrafts>;
  isSaving?: boolean;
  /** Which block to show: the builder shows outcomes and competencies on separate steps. */
  mode?: 'all' | 'outcomes' | 'competencies';
}) {
  const showOutcomes = mode !== 'competencies';
  const showCompetencies = mode !== 'outcomes';
  const queryClient = useQueryClient();
  const [draft, setLocalDraft] = useState<CourseOutcomesDraft | null>(
    () => draftsRef?.current.outcomes ?? null
  );
  const setDraft = (next: CourseOutcomesDraft | null) => {
    setLocalDraft(next);
    if (draftsRef) draftsRef.current.outcomes = next;
  };
  const [saveError, setSaveError] = useState<string | null>(null);

  const query = useQuery({
    ...(courseUuid
      ? getCourseLearningOutcomesOptions({ path: { uuid: courseUuid } })
      : {
          queryKey: getCourseLearningOutcomesQueryKey({ path: { uuid: '' } }),
          queryFn: skipToken,
        }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
  });
  const previewQuery = useQuery({
    ...(courseUuid
      ? getCourseAssessmentPreviewOptions({ path: { courseUuid } })
      : { queryKey: getCourseAssessmentPreviewQueryKey({ path: { courseUuid: '' } }), queryFn: skipToken }),
    enabled: Boolean(courseUuid) && showCompetencies,
    staleTime: STALE_TIMES.live,
  });
  const coverage = useMemo(() => {
    const map = new Map<string, Coverage>();
    for (const row of previewQuery.data?.data?.competencies ?? []) {
      if (!row.uuid) continue;
      map.set(row.uuid, {
        planned: row.planned_tasks ?? row.tasks?.length ?? 0,
        minimum: row.minimum_qualifying_tasks ?? 1,
        finalMapped: Boolean(row.final_evidence_mapped),
        ok: Boolean(row.coverage_ok),
        tasks: (row.tasks ?? []).map(task => task.title ?? 'Task'),
      });
    }
    return map;
  }, [previewQuery.data]);

  const mutation = useMutation(replaceCourseLearningOutcomesMutation());
  const busy = isSaving || mutation.isPending;
  const responseError =
    query.data?.error || query.data?.success === false
      ? new Error(getErrorMessage(query.data, 'Could not load the learning outcomes'))
      : null;

  const saved = useMemo(
    () => toDraft(responseError ? undefined : query.data?.data),
    [query.data, responseError]
  );
  // Objectives typed before outcomes were stored as rows seed the list. Edits here set `draft`, so
  // `objectives` only changes underneath this while the course itself loads.
  const seeded = useMemo<CourseOutcomesDraft>(
    () =>
      saved.outcomes.length || !courseUuid || !query.isSuccess
        ? EMPTY
        : { outcomes: readOutcomeLines(objectives).map(fromLine), competencies: [] },
    [saved, courseUuid, query.isSuccess, objectives]
  );
  const current = draft ?? (saved.outcomes.length ? saved : seeded);
  const dirty = draft !== null || (!saved.outcomes.length && seeded.outcomes.length > 0);
  const problem = outcomeDraftProblem(current);

  const update = (next: CourseOutcomesDraft) => {
    setDraft(next);
    setSaveError(null);
    onObjectivesChange(writeOutcomeLines(next.outcomes.map(row => row.description)));
  };
  const setOutcomes = (outcomes: CourseOutcomeDraft[]) => update({ ...current, outcomes });
  const setCompetencies = (competencies: CourseOutcomeCompetencyDraft[]) =>
    update({ ...current, competencies });
  const patchOutcome = (key: string, change: Partial<CourseOutcomeDraft>) =>
    setOutcomes(current.outcomes.map(row => (row.key === key ? { ...row, ...change } : row)));
  const patchCompetency = (key: string, change: Partial<CourseOutcomeCompetencyDraft>) =>
    setCompetencies(
      current.competencies.map(row => (row.key === key ? { ...row, ...change } : row))
    );
  const removeOutcome = (key: string) =>
    // Its competencies stay, serving their other outcomes, or none until one is chosen.
    update({
      outcomes: current.outcomes.filter(item => item.key !== key),
      competencies: current.competencies.map(competency => ({
        ...competency,
        outcomeKeys: competency.outcomeKeys.filter(item => item !== key),
      })),
    });
  const addCompetency = (name: string, outcomeKeys: string[]) => {
    const existing = current.competencies.find(row => competencyKey(row.name) === competencyKey(name));
    if (existing) {
      patchCompetency(existing.key, {
        outcomeKeys: [...new Set([...existing.outcomeKeys, ...outcomeKeys])],
      });
      return existing.key;
    }
    const key = crypto.randomUUID();
    setCompetencies([
      ...current.competencies,
      {
        key,
        name,
        description: '',
        level: '',
        outcomeKeys,
        rubrics: [],
        rules: DEFAULT_COMPETENCY_RULES,
      },
    ]);
    return key;
  };

  const save = async (uuid: string) => {
    if (!uuid || !dirty) return;
    if (problem) throw new Error(problem);
    setSaveError(null);
    const kept = current.outcomes.filter(row => row.description.trim());
    const indexOf = new Map(kept.map((row, index) => [row.key, index]));
    try {
      const response = await mutation.mutateAsync({
        path: { uuid },
        body: {
          outcomes: kept.map(row => ({
            uuid: row.uuid,
            description: row.description.trim(),
            learning_domain: row.domain ?? undefined,
            conditions: row.conditions.trim() || undefined,
            performance_standard: row.standard.trim() || undefined,
          })),
          competencies: current.competencies.map(competency => ({
            uuid: competency.uuid,
            name: competency.name.trim(),
            description: competency.description.trim() || undefined,
            level: competency.level.trim() || undefined,
            outcome_indexes: competency.outcomeKeys.flatMap(key => {
              const index = indexOf.get(key);
              return index === undefined ? [] : [index];
            }),
            rubric_uuids: competency.rubrics.map(rubric => rubric.uuid),
            attainment_threshold_percentage: competency.rules.threshold,
            minimum_qualifying_tasks: competency.rules.minimumTasks,
            evidence_aggregation: competency.rules.aggregation,
            required_for_completion: competency.rules.requiredForCompletion,
            final_evidence_required: competency.rules.finalEvidenceRequired,
            wallet_eligible: competency.rules.walletEligible,
          })),
        },
      });
      if (response.error || response.success === false) {
        throw new Error(getErrorMessage(response, 'Could not save the learning outcomes.'));
      }
      queryClient.setQueryData(getCourseLearningOutcomesQueryKey({ path: { uuid } }), response);
      void queryClient.invalidateQueries({ queryKey: getCourseAssessmentPreviewQueryKey({ path: { courseUuid: uuid } }) });
      setDraft(null);
    } catch (saveFailure) {
      const message = getErrorMessage(saveFailure, 'Could not save the learning outcomes.');
      setSaveError(message);
      throw saveFailure;
    }
  };

  useImperativeHandle(saveRef, () => ({
    savePending: save,
    validate: () => (dirty ? problem : null),
  }));

  if (query.isLoading) {
    return (
      <div className='space-y-2' aria-busy='true'>
        <Skeleton className='h-10 w-full' />
        <Skeleton className='h-10 w-full' />
      </div>
    );
  }
  if (query.isError || responseError) {
    return (
      <EmptyState
        variant='compact'
        title='Could not load the learning outcomes'
        description={getErrorMessage(query.error ?? responseError, 'Try again in a moment.')}
        action={
          <Button type='button' variant='outline' size='sm' onClick={() => void query.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }

  return (
    <div className='flex flex-col gap-5'>
      {showOutcomes && (
        <OutcomesStep
          draft={current}
          busy={busy}
          onBlur={onBlur}
          error={error}
          onAddOutcome={() => setOutcomes([...current.outcomes, fromLine('')])}
          onPatchOutcome={patchOutcome}
          onRemoveOutcome={removeOutcome}
          onAddCompetency={addCompetency}
          onPatchCompetency={patchCompetency}
        />
      )}
      {showCompetencies && (
        <CompetenciesStep
          draft={current}
          busy={busy}
          creatorUuid={creatorUuid}
          courseUuid={courseUuid}
          coverage={coverage}
          upgradeBlocked={dirty ? 'Save the course before upgrading a rubric' : undefined}
          onAddCompetency={addCompetency}
          onPatchCompetency={patchCompetency}
          onRemoveCompetency={key =>
            setCompetencies(current.competencies.filter(row => row.key !== key))
          }
        />
      )}
      {error && (
        <p id='course-outcomes-error' className='text-destructive text-sm' role='alert'>
          {error}
        </p>
      )}
      {saveError && (
        <p className='text-destructive text-sm' role='alert'>
          {saveError}
        </p>
      )}
      {dirty && (
        <div
          className={`flex items-center gap-2 text-sm ${problem ? 'text-destructive' : 'text-muted-foreground'}`}
          role='status'
        >
          {isSaving ? <Spinner /> : null}
          {problem ?? 'Outcomes and competencies are saved with the course.'}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- outcomes

function OutcomesStep({
  draft,
  busy,
  onBlur,
  error,
  onAddOutcome,
  onPatchOutcome,
  onRemoveOutcome,
  onAddCompetency,
  onPatchCompetency,
}: {
  draft: CourseOutcomesDraft;
  busy: boolean;
  onBlur: () => void;
  error?: string;
  onAddOutcome: () => void;
  onPatchOutcome: (key: string, change: Partial<CourseOutcomeDraft>) => void;
  onRemoveOutcome: (key: string) => void;
  onAddCompetency: (name: string, outcomeKeys: string[]) => string;
  onPatchCompetency: (key: string, change: Partial<CourseOutcomeCompetencyDraft>) => void;
}) {
  const { outcomes, competencies } = draft;
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selected = outcomes.find(row => row.key === selectedKey) ?? outcomes[0] ?? null;
  const selectedIndex = selected ? outcomes.indexOf(selected) : -1;
  const linked = selected ? competencies.filter(row => row.outcomeKeys.includes(selected.key)) : [];
  const [linking, setLinking] = useState(false);

  return (
    <>
      <Card>
        <CardHeader className='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
          <div className='flex items-center gap-2'>
            <Target className='text-primary h-4 w-4 shrink-0' />
            <div className='space-y-1'>
              <CardTitle className='text-base'>Course learning outcomes</CardTitle>
              <CardDescription>
                By the end of the course, the learner should be able to… Preview, as learners and
                reviewers see it.
              </CardDescription>
            </div>
          </div>
          <Button type='button' variant='outline' size='sm' disabled={busy} onClick={onAddOutcome}>
            <Plus className='h-4 w-4' />
            Add outcome
          </Button>
        </CardHeader>
        <CardContent>
          {outcomes.length === 0 ? (
            <EmptyState
              variant='compact'
              title='No learning outcomes yet'
              description='An outcome says what a learner can do at the end of the course.'
              className='py-5'
            />
          ) : (
            <div className='overflow-x-auto rounded-md border'>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className='w-24'>CLO ID</TableHead>
                    <TableHead>Course learning outcome</TableHead>
                    <TableHead className='w-44'>Learning domain</TableHead>
                    <TableHead className='w-32 text-right'>Competencies</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {outcomes.map((row, index) => {
                    const count = competencies.filter(c => c.outcomeKeys.includes(row.key)).length;
                    return (
                      <TableRow
                        key={row.key}
                        data-state={row.key === selected?.key ? 'selected' : undefined}
                        className='cursor-pointer'
                        onClick={() => setSelectedKey(row.key)}
                      >
                        <TableCell className='font-mono text-xs whitespace-nowrap'>{outcomeCode(row, index)}</TableCell>
                        <TableCell className='whitespace-normal'>
                          {row.description.trim() || (
                            <span className='text-muted-foreground italic'>Not written yet</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {row.domain ? (
                            LEARNING_DOMAIN_LABELS[row.domain]
                          ) : (
                            <Badge variant='outlineWarning'>Not set</Badge>
                          )}
                        </TableCell>
                        <TableCell className='text-right'>
                          {count || <Badge variant='outlineWarning'>None</Badge>}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {selected && (
        <div className='grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'>
          <Card>
            <CardHeader className='flex flex-row items-start justify-between gap-3'>
              <div className='space-y-1'>
                <CardTitle className='font-mono text-base'>{outcomeCode(selected, selectedIndex)}</CardTitle>
                <CardDescription>The course promise: what, under which conditions, to what standard.</CardDescription>
              </div>
              <Button
                type='button'
                variant='ghost'
                size='icon'
                aria-label={`Remove ${outcomeCode(selected, selectedIndex)}`}
                disabled={busy}
                onClick={() => onRemoveOutcome(selected.key)}
              >
                <Trash2 className='text-destructive h-4 w-4' />
              </Button>
            </CardHeader>
            <CardContent className='space-y-4'>
              <div className='space-y-1.5'>
                <Label htmlFor={`outcome-${selected.key}-description`}>What will the learner be able to do?</Label>
                <Input
                  id={`outcome-${selected.key}-description`}
                  value={selected.description}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? 'course-outcomes-error' : undefined}
                  placeholder='Play a steady eight-bar rhythm'
                  maxLength={500}
                  disabled={busy}
                  onBlur={onBlur}
                  onChange={event => onPatchOutcome(selected.key, { description: event.target.value })}
                />
                <p className='text-muted-foreground text-xs'>
                  Start with an action you can observe. Example: “Play a steady eight-bar rhythm”.
                </p>
              </div>
              <div className='space-y-1.5'>
                <Label htmlFor={`outcome-${selected.key}-domain`}>Learning domain</Label>
                <Select
                  value={selected.domain ?? 'none'}
                  disabled={busy}
                  onValueChange={value =>
                    onPatchOutcome(selected.key, { domain: value === 'none' ? null : (value as LearningDomain) })
                  }
                >
                  <SelectTrigger id={`outcome-${selected.key}-domain`} className='w-full'>
                    <SelectValue placeholder='Choose' />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value='none'>Choose</SelectItem>
                    {learningDomains.map(domain => (
                      <SelectItem key={domain} value={domain}>
                        {LEARNING_DOMAIN_LABELS[domain]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className='space-y-1.5'>
                <Label htmlFor={`outcome-${selected.key}-conditions`}>Under what conditions?</Label>
                <Input
                  id={`outcome-${selected.key}-conditions`}
                  value={selected.conditions}
                  placeholder='Unseen score, 60 seconds of preparation'
                  maxLength={1000}
                  disabled={busy}
                  onChange={event => onPatchOutcome(selected.key, { conditions: event.target.value })}
                />
              </div>
              <div className='space-y-1.5'>
                <Label htmlFor={`outcome-${selected.key}-standard`}>What does good performance look like?</Label>
                <Textarea
                  id={`outcome-${selected.key}-standard`}
                  value={selected.standard}
                  placeholder='At least 17 of 20 pitches correct at first reading'
                  maxLength={2000}
                  rows={3}
                  disabled={busy}
                  onChange={event => onPatchOutcome(selected.key, { standard: event.target.value })}
                />
                <p className='text-muted-foreground text-xs'>The measurable standard.</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className='flex flex-row items-start justify-between gap-3'>
              <div className='space-y-1'>
                <CardTitle className='text-base'>Competencies that show this outcome</CardTitle>
                <CardDescription>
                  One outcome may need several competencies, and one competency can serve several
                  outcomes. A competency is the skill you collect evidence for.
                </CardDescription>
              </div>
              <Popover open={linking} onOpenChange={setLinking}>
                <PopoverTrigger asChild>
                  <Button type='button' variant='outline' size='sm' disabled={busy || competencies.length === 0}>
                    <Link2 className='size-3.5' />
                    Link existing
                  </Button>
                </PopoverTrigger>
                <PopoverContent align='end' className='w-72 max-w-[calc(100vw-2rem)] space-y-2 p-3'>
                  <p className='text-sm font-medium'>Competencies for {outcomeCode(selected, selectedIndex)}</p>
                  {competencies.map(competency => {
                    const on = competency.outcomeKeys.includes(selected.key);
                    return (
                      <label key={competency.key} className='flex items-center gap-2 text-sm'>
                        <Checkbox
                          checked={on}
                          aria-label={`${competency.name} serves ${outcomeCode(selected, selectedIndex)}`}
                          onCheckedChange={checked =>
                            onPatchCompetency(competency.key, {
                              outcomeKeys:
                                checked === true
                                  ? [...competency.outcomeKeys, selected.key]
                                  : competency.outcomeKeys.filter(key => key !== selected.key),
                            })
                          }
                        />
                        <span className='min-w-0 truncate'>{competency.name}</span>
                      </label>
                    );
                  })}
                </PopoverContent>
              </Popover>
            </CardHeader>
            <CardContent className='space-y-3'>
              {linked.length === 0 ? (
                <p className='text-muted-foreground text-sm'>
                  No competency is linked to this outcome yet. Add one so the outcome can be assessed.
                </p>
              ) : (
                <ul className='divide-y rounded-md border'>
                  {linked.map(competency => {
                    const index = competencies.indexOf(competency);
                    return (
                      <li key={competency.key} className='flex items-center justify-between gap-2 px-3 py-2 text-sm'>
                        <span className='min-w-0'>
                          <span className='text-muted-foreground mr-2 font-mono text-xs'>
                            {competencyCode(competency, index)}
                          </span>
                          <span className='font-medium'>{competency.name}</span>
                          <span className='text-muted-foreground block text-xs'>
                            {competency.rubrics.length} rubric{competency.rubrics.length === 1 ? '' : 's'}
                            {' · '}
                            {ruleSummary(competency.rules)}
                          </span>
                        </span>
                        <button
                          type='button'
                          className='text-muted-foreground hover:text-foreground'
                          aria-label={`Unlink ${competency.name} from ${outcomeCode(selected, selectedIndex)}`}
                          disabled={busy}
                          onClick={() =>
                            onPatchCompetency(competency.key, {
                              outcomeKeys: competency.outcomeKeys.filter(key => key !== selected.key),
                            })
                          }
                        >
                          <X className='size-3.5' />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <NewCompetencyInput
                disabled={busy}
                placeholder='Add a competency, e.g. Pulse control'
                onAdd={name => onAddCompetency(name, [selected.key])}
              />
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------ competencies

const AGGREGATION_LABELS: Record<CompetencyEvidenceAggregation, string> = {
  weighted: 'Weighted by evidence weight',
  mean: 'Simple average',
  latest: 'Latest evidence only',
};

function ruleSummary(rules: CompetencyRulesDraft) {
  return `≥${rules.threshold}% · ${rules.minimumTasks} task${rules.minimumTasks === 1 ? '' : 's'}${
    rules.requiredForCompletion ? ' · needed to complete' : ''
  }${rules.finalEvidenceRequired ? ' · final evidence' : ''}`;
}

/** The attainment rule in plain words, as the engine applies it. */
function ruleSentence(rules: CompetencyRulesDraft) {
  const tasks = `${rules.minimumTasks} separate task${rules.minimumTasks === 1 ? '' : 's'}`;
  return `Attained when overall evidence averages ${rules.threshold}% or more, and at least ${tasks} ${
    rules.minimumTasks === 1 ? 'reaches' : 'reach'
  } ${rules.threshold}%${rules.finalEvidenceRequired ? ', including a final assessment' : ''}.`;
}

function CompetenciesStep({
  draft,
  busy,
  creatorUuid,
  courseUuid,
  coverage,
  upgradeBlocked,
  onAddCompetency,
  onPatchCompetency,
  onRemoveCompetency,
}: {
  draft: CourseOutcomesDraft;
  busy: boolean;
  creatorUuid?: string;
  courseUuid?: string;
  coverage: Map<string, Coverage>;
  upgradeBlocked?: string;
  onAddCompetency: (name: string, outcomeKeys: string[]) => string;
  onPatchCompetency: (key: string, change: Partial<CourseOutcomeCompetencyDraft>) => void;
  onRemoveCompetency: (key: string) => void;
}) {
  const { outcomes, competencies } = draft;
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selected = competencies.find(row => row.key === selectedKey) ?? competencies[0] ?? null;
  const codeOfOutcome = (key: string) => {
    const index = outcomes.findIndex(row => row.key === key);
    return index < 0 ? null : outcomeCode(outcomes[index] as CourseOutcomeDraft, index);
  };
  const defaultOutcomes = outcomes.length === 1 ? [outcomes[0]?.key ?? ''].filter(Boolean) : [];

  return (
    <>
      <Card>
        <CardHeader>
          <div className='space-y-1'>
            <CardTitle className='text-base'>Course competency registry</CardTitle>
            <CardDescription>
              One competency can serve several outcomes, and one outcome can need several competencies.
              Coverage is planned evidence from tasks, not learner attainment.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className='space-y-3'>
          {competencies.length === 0 ? (
            <EmptyState
              variant='compact'
              title='No competencies yet'
              description={
                outcomes.length
                  ? 'Add a competency and link it to a learning outcome.'
                  : 'Add an outcome first, then the competencies that show it.'
              }
              className='py-5'
            />
          ) : (
            <div className='overflow-x-auto rounded-md border'>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className='w-24'>ID</TableHead>
                    <TableHead>Competency</TableHead>
                    <TableHead>Related outcomes</TableHead>
                    <TableHead className='text-right'>Rubrics</TableHead>
                    <TableHead className='text-right'>Tasks</TableHead>
                    <TableHead>Coverage</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {competencies.map((row, index) => {
                    const cov = row.uuid ? coverage.get(row.uuid) : undefined;
                    const codes = row.outcomeKeys.map(codeOfOutcome).filter(Boolean);
                    return (
                      <TableRow
                        key={row.key}
                        data-state={row.key === selected?.key ? 'selected' : undefined}
                        className='cursor-pointer'
                        onClick={() => setSelectedKey(row.key)}
                      >
                        <TableCell className='font-mono text-xs whitespace-nowrap'>{competencyCode(row, index)}</TableCell>
                        <TableCell className='font-medium whitespace-normal'>{row.name}</TableCell>
                        <TableCell className='text-xs whitespace-normal'>
                          {codes.length ? codes.join(', ') : <Badge variant='outlineWarning'>No outcome</Badge>}
                        </TableCell>
                        <TableCell className='text-right'>{row.rubrics.length}</TableCell>
                        <TableCell className='text-right'>
                          {cov ? (
                            <>
                              {cov.planned}
                              <span className='text-muted-foreground text-xs'> needs {row.rules.minimumTasks}</span>
                            </>
                          ) : (
                            <span className='text-muted-foreground'>–</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {cov ? (
                            <Badge variant={cov.ok ? 'default' : 'destructive'}>{cov.ok ? 'Ready' : 'Gap'}</Badge>
                          ) : (
                            <Badge variant='outline'>{row.uuid ? '…' : 'Unsaved'}</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          <NewCompetencyInput
            disabled={busy}
            placeholder='Add a competency, e.g. Pulse control'
            onAdd={name => setSelectedKey(onAddCompetency(name, defaultOutcomes))}
          />
        </CardContent>
      </Card>

      {selected && (
        <CompetencyDetail
          key={selected.key}
          competency={selected}
          index={competencies.indexOf(selected)}
          outcomes={outcomes}
          coverage={selected.uuid ? coverage.get(selected.uuid) : undefined}
          creatorUuid={creatorUuid}
          courseUuid={courseUuid}
          upgradeBlocked={upgradeBlocked}
          disabled={busy}
          onChange={change => onPatchCompetency(selected.key, change)}
          onRemove={() => {
            onRemoveCompetency(selected.key);
            setSelectedKey(null);
          }}
        />
      )}
    </>
  );
}

function CompetencyDetail({
  competency,
  index,
  outcomes,
  coverage,
  creatorUuid,
  courseUuid,
  upgradeBlocked,
  disabled,
  onChange,
  onRemove,
}: {
  competency: CourseOutcomeCompetencyDraft;
  index: number;
  outcomes: readonly CourseOutcomeDraft[];
  coverage?: Coverage;
  creatorUuid?: string;
  courseUuid?: string;
  /** Why an upgrade cannot run right now (unsaved changes), or undefined when it can. */
  upgradeBlocked?: string;
  disabled: boolean;
  onChange: (change: Partial<CourseOutcomeCompetencyDraft>) => void;
  onRemove: () => void;
}) {
  const [linking, setLinking] = useState(false);
  const { rules } = competency;
  const patchRules = (change: Partial<CompetencyRulesDraft>) => onChange({ rules: { ...rules, ...change } });
  const number = (value: string, fallback: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  };
  const code = competencyCode(competency, index);
  const id = (field: string) => `competency-${competency.key}-${field}`;

  return (
    <Card>
        <CardHeader className='flex flex-row items-start justify-between gap-3'>
          <div className='space-y-1'>
            <CardTitle className='text-base'>
              <span className='text-muted-foreground mr-2 font-mono text-sm'>{code}</span>
              {competency.name}
            </CardTitle>
            <CardDescription>
              {competency.outcomeKeys.length
                ? `Serves ${competency.outcomeKeys
                    .map(key => {
                      const i = outcomes.findIndex(row => row.key === key);
                      return i < 0 ? null : outcomeCode(outcomes[i] as CourseOutcomeDraft, i);
                    })
                    .filter(Boolean)
                    .join(', ')}`
                : 'No outcome linked yet'}
            </CardDescription>
          </div>
          <Button
            type='button'
            variant='ghost'
            size='icon'
            aria-label={`Remove ${competency.name}`}
            disabled={disabled}
            onClick={onRemove}
          >
            <Trash2 className='text-destructive h-4 w-4' />
          </Button>
        </CardHeader>
      <CardContent>
        {competency.uuid && courseUuid && (
          <CompetencyFigures
            courseUuid={courseUuid}
            competencyUuid={competency.uuid}
            rubricUuids={competency.rubrics.map(rubric => rubric.uuid)}
            planned={coverage?.planned}
            minimumTasks={rules.minimumTasks}
          />
        )}
        <Tabs defaultValue='criteria'>
          <TabsList className='flex-wrap'>
            <TabsTrigger value='criteria'>Criteria and rubrics</TabsTrigger>
            <TabsTrigger value='evidence'>Lesson evidence</TabsTrigger>
            <TabsTrigger value='rules'>Rules</TabsTrigger>
          </TabsList>
          <TabsContent value='criteria' className='space-y-4 pt-3'>
            <div className='space-y-2'>
              <p className='text-sm font-medium'>Rubrics that evidence it</p>
              <div className='flex flex-wrap items-center gap-1.5'>
                {competency.rubrics.length === 0 && (
                  <span className='text-muted-foreground text-xs italic'>none yet</span>
                )}
                {competency.rubrics.map(rubric => (
                  <Badge key={rubric.uuid} variant='outline' className='max-w-full gap-1'>
                    <span className='truncate'>{rubric.title}</span>
                    {rubric.version != null && <span className='text-muted-foreground'>v{rubric.version}</span>}
                    {rubric.latestUuid && courseUuid && (
                      <RubricUpgradeButton
                        courseUuid={courseUuid}
                        rubric={rubric}
                        blocked={upgradeBlocked}
                        disabled={disabled}
                      />
                    )}
                    <button
                      type='button'
                      className='hover:text-foreground'
                      aria-label={`Unlink ${rubric.title} from ${competency.name}`}
                      disabled={disabled}
                      onClick={() =>
                        onChange({ rubrics: competency.rubrics.filter(item => item.uuid !== rubric.uuid) })
                      }
                    >
                      <X className='size-3' />
                    </button>
                  </Badge>
                ))}
                <Popover open={linking} onOpenChange={setLinking}>
                  <PopoverTrigger asChild>
                    <Button type='button' variant='outline' size='sm' className='h-7' disabled={disabled || !creatorUuid}>
                      <Link2 className='size-3.5' />
                      Link rubric
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align='start' className='w-80 max-w-[calc(100vw-2rem)] p-3'>
                    {linking && creatorUuid && (
                      <RubricChoices
                        creatorUuid={creatorUuid}
                        selectedUuids={competency.rubrics.map(rubric => rubric.uuid)}
                        label={`${code} ${competency.name}`}
                        allowNone={false}
                        onSelect={rubric => {
                          if (rubric && !competency.rubrics.some(item => item.uuid === rubric.uuid)) {
                            onChange({
                              rubrics: [...competency.rubrics, { uuid: rubric.uuid, title: rubric.title }],
                            });
                          }
                          setLinking(false);
                        }}
                      />
                    )}
                  </PopoverContent>
                </Popover>
              </div>
              <p className='text-muted-foreground text-xs'>
                Together, the rubrics across every competency are the course&apos;s master rubric, the only
                rubrics assessment tasks can mark against.
              </p>
            </div>
            {competency.uuid && courseUuid ? (
              <CompetencyCriteriaSection
                courseUuid={courseUuid}
                competencyUuid={competency.uuid}
                competencyName={competency.name}
                competencyCode={code}
                threshold={rules.threshold}
                rubricUuids={competency.rubrics.map(rubric => rubric.uuid)}
                disabled={disabled}
                onRubricBuilt={rubric => {
                  if (!competency.rubrics.some(item => item.uuid === rubric.uuid)) {
                    onChange({ rubrics: [...competency.rubrics, rubric] });
                  }
                }}
              />
            ) : (
              <p className='text-muted-foreground text-xs'>Save the course to add this competency&apos;s criteria and build its rubric.</p>
            )}
          </TabsContent>
          <TabsContent value='evidence' className='pt-3'>
            {competency.uuid && courseUuid ? (
              <CompetencyLessonEvidence
                courseUuid={courseUuid}
                competencyUuid={competency.uuid}
                competencyName={competency.name}
                threshold={rules.threshold}
              />
            ) : (
              <p className='text-muted-foreground text-sm'>Save the course first; evidence is read from its tasks.</p>
            )}
          </TabsContent>
          <TabsContent value='rules' className='pt-3'>
            <div className='grid gap-5 lg:grid-cols-2'>
              <div className='space-y-4'>
              <div className='grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]'>
                <div className='space-y-1.5'>
                  <Label htmlFor={id('name')}>Competency name</Label>
                  <Input
                    id={id('name')}
                    value={competency.name}
                    maxLength={255}
                    disabled={disabled}
                    onChange={event => onChange({ name: event.target.value })}
                  />
                </div>
                <div className='space-y-1.5'>
                  <Label htmlFor={id('level')}>Level</Label>
                  <Input
                    id={id('level')}
                    value={competency.level}
                    placeholder='Foundation'
                    maxLength={50}
                    disabled={disabled}
                    onChange={event => onChange({ level: event.target.value })}
                  />
                </div>
              </div>
              <div className='space-y-1.5'>
                <Label htmlFor={id('description')}>Description</Label>
                <Textarea
                  id={id('description')}
                  value={competency.description}
                  placeholder='The capability the learner acquires'
                  maxLength={2000}
                  rows={2}
                  disabled={disabled}
                  onChange={event => onChange({ description: event.target.value })}
                />
              </div>
              <fieldset className='space-y-2'>
                <legend className='text-sm font-medium'>Linked outcomes</legend>
                {outcomes.length === 0 ? (
                  <p className='text-muted-foreground text-sm'>Add an outcome on the previous step first.</p>
                ) : (
                  outcomes.map((outcome, outcomeIndex) => {
                    const on = competency.outcomeKeys.includes(outcome.key);
                    return (
                      <label key={outcome.key} className='flex items-start gap-2 text-sm'>
                        <Checkbox
                          className='mt-0.5'
                          checked={on}
                          disabled={disabled}
                          aria-label={`${competency.name} serves ${outcomeCode(outcome, outcomeIndex)}`}
                          onCheckedChange={checked =>
                            onChange({
                              outcomeKeys:
                                checked === true
                                  ? [...competency.outcomeKeys, outcome.key]
                                  : competency.outcomeKeys.filter(key => key !== outcome.key),
                            })
                          }
                        />
                        <span>
                          <span className='text-muted-foreground mr-1 font-mono text-xs'>{outcomeCode(outcome, outcomeIndex)}</span>
                          {outcome.description.trim() || <span className='text-muted-foreground italic'>Not written yet</span>}
                        </span>
                      </label>
                    );
                  })
                )}
              </fieldset>
              </div>
              <div className='space-y-5'>
        <Card>
          <CardHeader>
            <CardTitle className='text-base'>Attainment rules</CardTitle>
            <CardDescription>{ruleSentence(rules)}</CardDescription>
          </CardHeader>
          <CardContent className='space-y-3'>
            <div className='grid grid-cols-2 gap-2'>
              <div className='space-y-1'>
                <Label htmlFor={id('threshold')} className='text-xs'>
                  Attainment threshold (%)
                </Label>
                <Input
                  id={id('threshold')}
                  type='number'
                  min={0}
                  max={100}
                  step={1}
                  value={rules.threshold}
                  disabled={disabled}
                  onChange={event => patchRules({ threshold: number(event.target.value, rules.threshold) })}
                />
              </div>
              <div className='space-y-1'>
                <Label htmlFor={id('minimum')} className='text-xs'>
                  Minimum qualifying tasks
                </Label>
                <Input
                  id={id('minimum')}
                  type='number'
                  min={1}
                  max={100}
                  step={1}
                  value={rules.minimumTasks}
                  disabled={disabled}
                  onChange={event => patchRules({ minimumTasks: number(event.target.value, rules.minimumTasks) })}
                />
              </div>
            </div>
            <p className='text-muted-foreground text-xs'>
              The score evidence must average, and each qualifying task must reach. Two criteria in one
              task count once.
            </p>
            <div className='space-y-1'>
              <Label htmlFor={id('aggregation')} className='text-xs'>
                How evidence is combined
              </Label>
              <Select
                value={rules.aggregation}
                disabled={disabled}
                onValueChange={value => patchRules({ aggregation: value as CompetencyEvidenceAggregation })}
              >
                <SelectTrigger id={id('aggregation')} className='w-full'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {competencyEvidenceAggregations.map(option => (
                    <SelectItem key={option} value={option}>
                      {AGGREGATION_LABELS[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <fieldset className='space-y-2'>
              <legend className='text-xs font-medium'>Requirements</legend>
              {(
                [
                  ['finalEvidenceRequired', 'Needs evidence from a final assessment'],
                  ['requiredForCompletion', 'Must be attained to complete the course'],
                  ['walletEligible', 'Can be issued to the Skills Wallet'],
                ] as const
              ).map(([field, text]) => (
                <label key={field} className='flex items-center gap-2 text-sm'>
                  <Checkbox
                    checked={rules[field]}
                    disabled={disabled}
                    aria-label={`${text} (${competency.name})`}
                    onCheckedChange={checked => patchRules({ [field]: checked === true })}
                  />
                  <span>{text}</span>
                </label>
              ))}
            </fieldset>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className='text-base'>Is this achievable?</CardTitle>
            <CardDescription>Planned coverage from the assessment tasks, not learner attainment.</CardDescription>
          </CardHeader>
          <CardContent>
            {!coverage ? (
              <p className='text-muted-foreground text-sm'>
                {competency.uuid ? 'Checking the tasks…' : 'Save the course, then map tasks to this competency on the Assessment tasks step.'}
              </p>
            ) : (
              <ul className='space-y-1.5 text-sm'>
                <li className='flex items-center justify-between gap-2'>
                  <span>Planned tasks</span>
                  <Badge variant={coverage.planned >= rules.minimumTasks ? 'default' : 'destructive'}>
                    {coverage.planned} of {rules.minimumTasks}
                  </Badge>
                </li>
                <li className='text-muted-foreground text-xs'>
                  {coverage.planned >= rules.minimumTasks
                    ? 'Enough tasks are mapped.'
                    : `Map ${rules.minimumTasks - coverage.planned} more task${
                        rules.minimumTasks - coverage.planned === 1 ? '' : 's'
                      }, or lower the minimum.`}
                </li>
                <li className='text-muted-foreground text-xs'>
                  {rules.finalEvidenceRequired
                    ? coverage.finalMapped
                      ? 'A final assessment is mapped.'
                      : 'No final assessment is mapped, so nobody could attain this.'
                    : 'Final evidence is not required.'}
                </li>
                {coverage.tasks.length > 0 && (
                  <li className='text-muted-foreground text-xs'>Collected in {coverage.tasks.join(', ')}.</li>
                )}
              </ul>
            )}
          </CardContent>
        </Card>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}

/**
 * The prototype's figures strip above the competency tabs: how much of the rubric serves this
 * competency, and whether enough tasks are planned. Reads the same evaluation query as the criteria
 * section below it, so it costs no extra request.
 */
function CompetencyFigures({
  courseUuid,
  competencyUuid,
  rubricUuids,
  planned,
  minimumTasks,
}: {
  courseUuid: string;
  competencyUuid: string;
  rubricUuids: string[];
  planned?: number;
  minimumTasks: number;
}) {
  const query = useQuery({
    ...getCourseEvaluationOptions({ path: { courseUuid } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
  });
  const api = query.data?.data as CourseEvaluation | undefined;
  const figures = useMemo(() => {
    const criteria = api?.criteria ?? [];
    const own = new Set(rubricUuids);
    const mine = (links?: { competency_uuid?: string }[]) =>
      (links ?? []).filter(link => link.competency_uuid === competencyUuid);
    return {
      mapped: criteria.filter(criterion => mine(criterion.links).length > 0).length,
      inRubrics: criteria.filter(criterion => criterion.rubric_uuid && own.has(criterion.rubric_uuid)).length,
      defaults: criteria.reduce((sum, criterion) => sum + mine(criterion.links).length, 0),
    };
  }, [api, competencyUuid, rubricUuids]);
  if (query.isError || api === undefined) return null;
  const items: [number | string, string][] = [
    [figures.mapped, figures.mapped === 1 ? 'mapped criterion' : 'mapped criteria'],
    [figures.inRubrics, `${figures.inRubrics === 1 ? 'criterion' : 'criteria'} in its ${rubricUuids.length === 1 ? 'rubric' : 'rubrics'}`],
    [planned ?? '–', `planned tasks (minimum ${minimumTasks})`],
    [figures.defaults, figures.defaults === 1 ? 'reusable default' : 'reusable defaults'],
  ];
  return (
    <div className='mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4'>
      {items.map(([value, label]) => (
        <div key={label} className='rounded-md border px-3 py-2'>
          <p className='text-lg font-semibold'>{value}</p>
          <p className='text-muted-foreground text-xs'>{label}</p>
        </div>
      ))}
    </div>
  );
}

/**
 * The tasks that give evidence for one competency, as the prototype's Lesson evidence tab: where
 * each piece of evidence is collected, how much it counts, and the rule it must meet. Read from the
 * competency matrix, so it is planned coverage, not learner attainment.
 */
function CompetencyLessonEvidence({
  courseUuid,
  competencyUuid,
  competencyName,
  threshold,
}: {
  courseUuid: string;
  competencyUuid: string;
  competencyName: string;
  threshold: number;
}) {
  const query = useQuery({
    ...getCourseCompetencyMatrixOptions({ path: { courseUuid } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
    refetchOnMount: 'always',
  });
  if (query.isLoading) return <Skeleton className='h-32 w-full' />;
  const matrix = query.data?.data as CourseCompetencyMatrix | undefined;
  if (query.isError || !matrix) {
    return <p className='text-destructive text-sm'>{getErrorMessage(query.error ?? query.data, 'Could not load the evidence.')}</p>;
  }
  const lessons = new Map((matrix.lessons ?? []).map(lesson => [lesson.lesson_uuid, lesson]));
  const tasks = new Map((matrix.tasks ?? []).map(task => [task.line_item_uuid, task]));
  const competency = (matrix.competencies ?? []).find(row => row.uuid === competencyUuid);
  const rows = (competency?.cells ?? []).flatMap(cell => {
    const task = tasks.get(cell.line_item_uuid);
    return (cell.evidence ?? []).map((evidence, index) => ({ key: `${cell.line_item_uuid}-${index}`, task, evidence }));
  });
  if (rows.length === 0) {
    return (
      <EmptyState
        variant='compact'
        title='No task gives evidence yet'
        description={`Open a task on the Assessment tasks step and link one of its criteria to ${competencyName}.`}
      />
    );
  }
  return (
    <div className='space-y-2'>
      <div className='overflow-x-auto rounded-md border'>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Task</TableHead>
              <TableHead>Lesson</TableHead>
              <TableHead>Source</TableHead>
              <TableHead className='text-right'>Relative weight</TableHead>
              <TableHead>Source minimum</TableHead>
              <TableHead>Rule</TableHead>
              <TableHead>Instrument</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ key, task, evidence }) => {
              const lesson = task?.lesson_uuid ? lessons.get(task.lesson_uuid) : undefined;
              return (
                <TableRow key={key}>
                  <TableCell className='text-sm whitespace-normal'>
                    {task ? `${task.code} · ${task.title}` : '—'}
                    {task?.final_assessment && (
                      <Badge variant='outline' className='ml-1.5'>
                        Final
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className='text-sm whitespace-normal'>
                    {lesson ? `Lesson ${lesson.lesson_number}: ${lesson.title ?? ''}` : '—'}
                  </TableCell>
                  <TableCell className='text-sm whitespace-normal'>{evidence.source}</TableCell>
                  <TableCell className='text-right text-sm'>{evidence.evidence_weight ?? 1}</TableCell>
                  <TableCell className='text-sm'>
                    {evidence.minimum_percentage != null ? (
                      `${evidence.minimum_percentage}%`
                    ) : (
                      <>
                        {threshold}% <Badge variant='outline'>Inherited</Badge>
                      </>
                    )}
                  </TableCell>
                  <TableCell className='text-sm'>
                    {evidence.required ? <Badge>Required</Badge> : 'Optional'}
                  </TableCell>
                  <TableCell className='text-xs whitespace-normal'>{task?.instrument ?? '—'}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <p className='text-muted-foreground text-xs'>
        Evidence weights are relative numbers that decide only the competency; grading weights decide the task score.
      </p>
    </div>
  );
}
/** Moves the course to a rubric's latest version; the outcomes reload with the new link. */
function RubricUpgradeButton({
  courseUuid,
  rubric,
  blocked,
  disabled,
}: {
  courseUuid: string;
  rubric: { uuid: string; title: string };
  blocked?: string;
  disabled: boolean;
}) {
  const queryClient = useQueryClient();
  const upgrade = useMutation(upgradeCourseRubricMutation());
  const run = async () => {
    try {
      const response = await upgrade.mutateAsync({ path: { courseUuid, rubricUuid: rubric.uuid } });
      if (response.error || response.success === false) {
        throw new Error(getErrorMessage(response, 'Could not upgrade the rubric.'));
      }
      const result = response.data;
      toast.success(
        `${rubric.title} moved to v${result?.to_version ?? ''}${
          result?.dropped_rows ? `; ${result.dropped_rows} task mapping${result.dropped_rows === 1 ? '' : 's'} dropped` : ''
        }.`
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getCourseLearningOutcomesQueryKey({ path: { uuid: courseUuid } }) }),
        queryClient.invalidateQueries({ queryKey: ['getCourseAssessments'] }),
        queryClient.invalidateQueries({ queryKey: ['getLineItems'] }),
      ]);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not upgrade the rubric.'));
    }
  };
  return (
    <button
      type='button'
      className='text-primary hover:underline disabled:opacity-50'
      title={blocked ?? `A newer version of ${rubric.title} exists; move this course to it`}
      aria-label={`Upgrade ${rubric.title} to its latest version`}
      disabled={disabled || upgrade.isPending || Boolean(blocked)}
      onClick={() => void run()}
    >
      {upgrade.isPending ? '…' : 'Upgrade'}
    </button>
  );
}

/** Names a new competency. Enter or the button adds it; the field clears for the next one. */
function NewCompetencyInput({
  disabled,
  placeholder,
  onAdd,
}: {
  disabled: boolean;
  placeholder: string;
  onAdd: (name: string) => void;
}) {
  const [name, setName] = useState('');
  const submit = () => {
    const clean = name.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    onAdd(clean);
    setName('');
  };
  return (
    <div className='flex max-w-md items-center gap-2'>
      <Input
        value={name}
        aria-label='New competency name'
        placeholder={placeholder}
        maxLength={255}
        disabled={disabled}
        onChange={event => setName(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter') {
            event.preventDefault();
            submit();
          }
        }}
      />
      <Button type='button' variant='outline' size='sm' disabled={disabled || !name.trim()} onClick={submit}>
        <Plus className='h-4 w-4' />
        Add
      </Button>
    </div>
  );
}
