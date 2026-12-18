'use client';

import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2, Plus, Target, Trash2, X } from 'lucide-react';
import { type Ref, type RefObject, useImperativeHandle, useMemo, useState } from 'react';
import { RubricChoices } from '@/app/dashboard/course-creator/_components/evaluation-rubric-picker';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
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
import type {
  CourseOutcomeCompetencyDraft,
  CourseOutcomeDraft,
  CourseOutcomesDraft,
  CourseSetupDrafts,
  CourseSetupSectionRef,
} from '@/lib/course-setup';
import { getErrorMessage } from '@/lib/error-utils';
import { STALE_TIMES } from '@/lib/query-client';
import {
  getCourseLearningOutcomesOptions,
  getCourseLearningOutcomesQueryKey,
  replaceCourseLearningOutcomesMutation,
} from '@/services/client/@tanstack/react-query.gen';
import type { CourseLearningOutcome } from '@/services/client/types.gen';
import { SkillPicker } from '@/src/features/skills/components/skill-picker';
import { outcomeDraftProblem, readOutcomeLines, writeOutcomeLines } from './outcome-text';

const EMPTY: CourseOutcomesDraft = { outcomes: [], competencies: [] };

function toDraft(outcomes: readonly CourseLearningOutcome[] | undefined): CourseOutcomesDraft {
  const draft: CourseOutcomesDraft = { outcomes: [], competencies: [] };
  for (const outcome of outcomes ?? []) {
    const key = outcome.uuid ?? crypto.randomUUID();
    draft.outcomes.push({ key, uuid: outcome.uuid, description: outcome.description ?? '' });
    for (const competency of outcome.competencies ?? []) {
      if (!competency.skill_uuid) continue;
      draft.competencies.push({
        key: competency.uuid ?? crypto.randomUUID(),
        uuid: competency.uuid,
        outcomeKey: key,
        skill: { uuid: competency.skill_uuid, name: competency.skill_name ?? 'Competency' },
        rubrics: (competency.rubrics ?? []).flatMap(rubric =>
          rubric.uuid ? [{ uuid: rubric.uuid, title: rubric.title ?? 'Rubric' }] : []
        ),
      });
    }
  }
  return draft;
}

const fromLine = (description: string): CourseOutcomeDraft => ({
  key: crypto.randomUUID(),
  description,
});

const outcomeLabel = (outcome: CourseOutcomeDraft, index: number) => {
  const text = outcome.description.trim();
  return `Outcome ${index + 1}${text ? `: ${text}` : ''}`;
};

/**
 * The course's learning outcomes (`GET/PUT /api/v1/courses/{uuid}/learning-outcomes`) and, in a
 * second block, the competencies: each is a skill from the taxonomy, linked to the outcome it
 * develops and to the rubrics that evidence it. Those rubrics, across every competency, are the
 * course's master rubric: the only ones the course's assessment components can mark against.
 * The list is staged with the course form and saved after the course, and mirrored into
 * `objectives` so the form's validation and every page that shows the objectives keep working.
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
  // Objectives typed before outcomes were stored as rows still need a competency each. Edits here
  // set `draft`, so `objectives` only changes underneath this while the course itself loads.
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
  const setOutcomes = (outcomes: CourseOutcomeDraft[]) =>
    update({ ...current, outcomes });
  const setCompetencies = (competencies: CourseOutcomeCompetencyDraft[]) =>
    update({ ...current, competencies });
  const patchCompetency = (key: string, change: Partial<CourseOutcomeCompetencyDraft>) =>
    setCompetencies(
      current.competencies.map(row => (row.key === key ? { ...row, ...change } : row))
    );

  const save = async (uuid: string) => {
    if (!uuid || !dirty) return;
    if (problem) throw new Error(problem);
    setSaveError(null);
    try {
      const response = await mutation.mutateAsync({
        path: { uuid },
        body: {
          outcomes: current.outcomes
            .filter(row => row.description.trim())
            .map(row => ({
              uuid: row.uuid,
              description: row.description.trim(),
              competencies: current.competencies
                .filter(competency => competency.outcomeKey === row.key)
                .map(competency => ({
                  uuid: competency.uuid,
                  skill_uuid: competency.skill.uuid,
                  rubric_uuids: competency.rubrics.map(rubric => rubric.uuid),
                })),
            })),
        },
      });
      if (response.error || response.success === false) {
        throw new Error(getErrorMessage(response, 'Could not save the learning outcomes.'));
      }
      queryClient.setQueryData(getCourseLearningOutcomesQueryKey({ path: { uuid } }), response);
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

  const outcomesWithout = new Set(
    current.outcomes
      .filter(
        outcome =>
          outcome.description.trim() &&
          !current.competencies.some(competency => competency.outcomeKey === outcome.key)
      )
      .map(outcome => outcome.key)
  );

  return (
    <Card>
      <CardHeader className='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
        <div className='flex items-center gap-2'>
          <Target className='text-primary h-4 w-4 shrink-0' />
          <div className='space-y-1'>
            <CardTitle className='text-base'>
              {mode === 'competencies' ? 'Competencies' : 'Learning outcomes'}
            </CardTitle>
            <CardDescription>
              {mode === 'competencies'
                ? 'The competencies the course builds, each linked to the outcome it develops and the rubrics that assess it.'
                : 'What learners can do by the end of the course.'}
            </CardDescription>
          </div>
        </div>
        {showOutcomes && (
          <Button
            type='button'
            variant='outline'
            size='sm'
            disabled={busy}
            onClick={() => setOutcomes([...current.outcomes, fromLine('')])}
          >
            <Plus className='h-4 w-4' />
            Add outcome
          </Button>
        )}
      </CardHeader>
      <CardContent className='flex flex-col gap-5'>
        {query.isLoading ? (
          <div className='space-y-2' aria-busy='true'>
            <Skeleton className='h-10 w-full' />
            <Skeleton className='h-10 w-full' />
          </div>
        ) : query.isError || responseError ? (
          <EmptyState
            variant='compact'
            title='Could not load the learning outcomes'
            description={getErrorMessage(query.error ?? responseError, 'Try again in a moment.')}
            action={
              <Button
                type='button'
                variant='outline'
                size='sm'
                onClick={() => void query.refetch()}
              >
                Try again
              </Button>
            }
          />
        ) : (
          <>
            {current.outcomes.length === 0 ? (
              <EmptyState
                variant='compact'
                title='No outcomes yet.'
                description={
                  showOutcomes ? undefined : 'Add learning outcomes on the previous step first.'
                }
                className='py-5'
              />
            ) : !showOutcomes ? (
              <ol className='flex flex-col gap-1.5'>
                {current.outcomes.map((row, index) => (
                  <li key={row.key} className='flex items-center gap-2 text-sm'>
                    <span className='bg-primary/10 text-primary flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold'>
                      {index + 1}
                    </span>
                    <span className='text-muted-foreground truncate'>
                      {row.description.trim() || 'Untitled outcome'}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <ol className='flex flex-col gap-2'>
                {current.outcomes.map((row, index) => (
                  <li key={row.key} className='flex items-center gap-2'>
                    <span className='bg-primary/10 text-primary flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs font-semibold'>
                      {index + 1}
                    </span>
                    <Input
                      value={row.description}
                      aria-label={`Outcome ${index + 1}`}
                      aria-invalid={Boolean(error) || outcomesWithout.has(row.key)}
                      aria-describedby={error ? 'course-outcomes-error' : undefined}
                      placeholder='Learners will be able to…'
                      disabled={busy}
                      onBlur={onBlur}
                      onChange={event =>
                        setOutcomes(
                          current.outcomes.map(item =>
                            item.key === row.key
                              ? { ...item, description: event.target.value }
                              : item
                          )
                        )
                      }
                    />
                    <Button
                      type='button'
                      variant='ghost'
                      size='icon'
                      className='shrink-0'
                      aria-label={`Remove outcome ${index + 1}`}
                      disabled={busy}
                      onClick={() =>
                        // Its competencies stay, unassigned, so they can be moved to another outcome.
                        update({
                          outcomes: current.outcomes.filter(item => item.key !== row.key),
                          competencies: current.competencies.map(competency =>
                            competency.outcomeKey === row.key
                              ? { ...competency, outcomeKey: null }
                              : competency
                          ),
                        })
                      }
                    >
                      <Trash2 className='text-destructive h-4 w-4' />
                    </Button>
                  </li>
                ))}
              </ol>
            )}

            {showCompetencies && (
            <section
              className={showOutcomes ? 'space-y-3 border-t pt-4' : 'space-y-3'}
              aria-labelledby='course-competencies-heading'
            >
              <div className='space-y-1'>
                <h4 id='course-competencies-heading' className='text-sm font-semibold'>
                  Competencies
                </h4>
                <p className='text-muted-foreground text-sm'>
                  Add each competency the course builds, choose the outcome it belongs to, then link
                  the rubrics that assess it. Together those rubrics form the course&apos;s master
                  rubric, the only rubrics assessment components can use.
                </p>
              </div>
              {current.competencies.length > 0 && (
                <ol className='flex flex-col gap-2'>
                  {current.competencies.map((competency, index) => (
                    <CompetencyRow
                      key={competency.key}
                      competency={competency}
                      index={index}
                      outcomes={current.outcomes}
                      siblings={current.competencies}
                      creatorUuid={creatorUuid}
                      disabled={busy}
                      onChange={change => patchCompetency(competency.key, change)}
                      onRemove={() =>
                        setCompetencies(current.competencies.filter(row => row.key !== competency.key))
                      }
                    />
                  ))}
                </ol>
              )}
              <div className='max-w-sm'>
                <SkillPicker
                  disabled={busy}
                  placeholder='Add a competency…'
                  aria-label='Add a competency'
                  onPick={skill =>
                    setCompetencies([
                      ...current.competencies,
                      {
                        key: crypto.randomUUID(),
                        outcomeKey:
                          current.outcomes.length === 1 ? (current.outcomes[0]?.key ?? null) : null,
                        skill: { uuid: skill.uuid, name: skill.name },
                        rubrics: [],
                      },
                    ])
                  }
                />
              </div>
            </section>
            )}
          </>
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
      </CardContent>
    </Card>
  );
}

function CompetencyRow({
  competency,
  index,
  outcomes,
  siblings,
  creatorUuid,
  disabled,
  onChange,
  onRemove,
}: {
  competency: CourseOutcomeCompetencyDraft;
  index: number;
  outcomes: readonly CourseOutcomeDraft[];
  siblings: readonly CourseOutcomeCompetencyDraft[];
  creatorUuid?: string;
  disabled: boolean;
  onChange: (change: Partial<CourseOutcomeCompetencyDraft>) => void;
  onRemove: () => void;
}) {
  const [linking, setLinking] = useState(false);
  const label = `Competency ${index + 1}, ${competency.skill.name}`;
  const assigned = outcomes.some(outcome => outcome.key === competency.outcomeKey);
  // An outcome that already has this skill through another row is not offered again.
  const taken = new Set(
    siblings
      .filter(row => row.key !== competency.key && row.skill.uuid === competency.skill.uuid)
      .map(row => row.outcomeKey)
  );

  return (
    <li className='bg-muted/40 grid gap-2 rounded-md border p-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-start'>
      <div className='min-w-0 space-y-1.5'>
        <Badge variant='secondary' className='max-w-full'>
          <span className='truncate'>{competency.skill.name}</span>
        </Badge>
        <Select
          value={assigned && competency.outcomeKey ? competency.outcomeKey : ''}
          disabled={disabled || outcomes.length === 0}
          onValueChange={value => onChange({ outcomeKey: value })}
        >
          <SelectTrigger
            className='w-full'
            aria-label={`Outcome for ${competency.skill.name}`}
            aria-invalid={!assigned}
          >
            <SelectValue
              placeholder={outcomes.length ? 'Choose its outcome…' : 'Add an outcome first'}
            />
          </SelectTrigger>
          <SelectContent>
            {outcomes.map((outcome, outcomeIndex) => (
              <SelectItem
                key={outcome.key}
                value={outcome.key}
                disabled={taken.has(outcome.key)}
              >
                {outcomeLabel(outcome, outcomeIndex)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className='flex min-w-0 flex-wrap items-center gap-1.5 sm:pt-7'>
        <span className='text-muted-foreground text-xs'>Rubrics:</span>
        {competency.rubrics.length === 0 && (
          <span className='text-muted-foreground text-xs italic'>none yet</span>
        )}
        {competency.rubrics.map(rubric => (
          <Badge key={rubric.uuid} variant='outline' className='max-w-full gap-1'>
            <span className='truncate'>{rubric.title}</span>
            <button
              type='button'
              className='hover:text-foreground'
              aria-label={`Unlink ${rubric.title} from ${competency.skill.name}`}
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
            <Button
              type='button'
              variant='outline'
              size='sm'
              className='h-7'
              disabled={disabled || !creatorUuid}
            >
              <Link2 className='size-3.5' />
              Link rubric
            </Button>
          </PopoverTrigger>
          <PopoverContent align='start' className='w-80 max-w-[calc(100vw-2rem)] p-3'>
            {linking && creatorUuid && (
              <RubricChoices
                creatorUuid={creatorUuid}
                selectedUuids={competency.rubrics.map(rubric => rubric.uuid)}
                label={label}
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

      <Button
        type='button'
        variant='ghost'
        size='icon'
        className='size-7 shrink-0 justify-self-end'
        aria-label={`Remove ${label}`}
        disabled={disabled}
        onClick={onRemove}
      >
        <X className='size-3.5' />
      </Button>
    </li>
  );
}
