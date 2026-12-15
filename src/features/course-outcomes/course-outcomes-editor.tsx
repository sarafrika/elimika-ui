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
import { Skeleton } from '@/components/ui/skeleton';
import Spinner from '@/components/ui/spinner';
import type {
  CourseOutcomeDraft,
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

function toDrafts(outcomes: readonly CourseLearningOutcome[] | undefined): CourseOutcomeDraft[] {
  return (outcomes ?? []).map(outcome => ({
    key: outcome.uuid ?? crypto.randomUUID(),
    uuid: outcome.uuid,
    description: outcome.description ?? '',
    skill: outcome.skill_uuid
      ? { uuid: outcome.skill_uuid, name: outcome.skill_name ?? 'Competency' }
      : null,
    rubrics: (outcome.rubrics ?? []).flatMap(rubric =>
      rubric.uuid ? [{ uuid: rubric.uuid, title: rubric.title ?? 'Rubric' }] : []
    ),
  }));
}

const fromLine = (description: string): CourseOutcomeDraft => ({
  key: crypto.randomUUID(),
  description,
  skill: null,
  rubrics: [],
});

/**
 * The course's learning outcomes (`GET/PUT /api/v1/courses/{uuid}/learning-outcomes`). Each outcome
 * links one competency from the skills taxonomy and the rubrics that evidence it; those rubrics are
 * the only ones the course's assessment components can mark against. The list is staged with the
 * course form and saved after the course, and mirrored into `objectives` so the form's validation and
 * every page that shows the objectives keep working.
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
}) {
  const queryClient = useQueryClient();
  const [rows, setLocalRows] = useState<CourseOutcomeDraft[] | null>(
    () => draftsRef?.current.outcomes ?? null
  );
  const setRows = (next: CourseOutcomeDraft[] | null) => {
    setLocalRows(next);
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
    () => toDrafts(responseError ? undefined : query.data?.data),
    [query.data, responseError]
  );
  // Objectives typed before outcomes were stored as rows still need a competency each. Edits here
  // set `rows`, so `objectives` only changes underneath this while the course itself loads.
  const seeded = useMemo(
    () =>
      saved.length || !courseUuid || !query.isSuccess
        ? []
        : readOutcomeLines(objectives).map(fromLine),
    [saved, courseUuid, query.isSuccess, objectives]
  );
  const current = rows ?? (saved.length ? saved : seeded);
  const dirty = rows !== null || (!saved.length && seeded.length > 0);
  const problem = outcomeDraftProblem(current);

  const update = (next: CourseOutcomeDraft[]) => {
    setRows(next);
    setSaveError(null);
    onObjectivesChange(writeOutcomeLines(next.map(row => row.description)));
  };
  const patch = (key: string, change: Partial<CourseOutcomeDraft>) =>
    update(current.map(row => (row.key === key ? { ...row, ...change } : row)));

  const save = async (uuid: string) => {
    if (!uuid || !dirty) return;
    if (problem) throw new Error(problem);
    setSaveError(null);
    try {
      const response = await mutation.mutateAsync({
        path: { uuid },
        body: {
          outcomes: current
            .filter(row => row.description.trim())
            .map(row => ({
              uuid: row.uuid,
              description: row.description.trim(),
              skill_uuid: row.skill?.uuid ?? '',
              rubric_uuids: row.rubrics.map(rubric => rubric.uuid),
            })),
        },
      });
      if (response.error || response.success === false) {
        throw new Error(getErrorMessage(response, 'Could not save the learning outcomes.'));
      }
      queryClient.setQueryData(getCourseLearningOutcomesQueryKey({ path: { uuid } }), response);
      setRows(null);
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

  return (
    <Card>
      <CardHeader className='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
        <div className='flex items-center gap-2'>
          <Target className='text-primary h-4 w-4 shrink-0' />
          <div className='space-y-1'>
            <CardTitle className='text-base'>Learning outcomes</CardTitle>
            <CardDescription>
              What learners can do by the end of the course. Link each outcome to the competency it
              builds and the rubrics that assess it; assessment components can only use these
              rubrics.
            </CardDescription>
          </div>
        </div>
        <Button
          type='button'
          variant='outline'
          size='sm'
          disabled={busy}
          onClick={() => update([...current, fromLine('')])}
        >
          <Plus className='h-4 w-4' />
          Add outcome
        </Button>
      </CardHeader>
      <CardContent className='flex flex-col gap-3'>
        {query.isLoading ? (
          <div className='space-y-2' aria-busy='true'>
            <Skeleton className='h-16 w-full' />
            <Skeleton className='h-16 w-full' />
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
        ) : current.length === 0 ? (
          <EmptyState variant='compact' title='No outcomes yet.' className='py-5' />
        ) : (
          <ol className='flex flex-col gap-3'>
            {current.map((row, index) => (
              <OutcomeRow
                key={row.key}
                row={row}
                index={index}
                creatorUuid={creatorUuid}
                disabled={busy}
                invalid={Boolean(error)}
                onBlur={onBlur}
                onChange={change => patch(row.key, change)}
                onRemove={() => update(current.filter(item => item.key !== row.key))}
              />
            ))}
          </ol>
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
          <p className='text-muted-foreground flex items-center gap-2 text-sm' role='status'>
            {isSaving ? <Spinner /> : null}
            {problem ?? 'Outcomes are saved with the course.'}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function OutcomeRow({
  row,
  index,
  creatorUuid,
  disabled,
  invalid,
  onBlur,
  onChange,
  onRemove,
}: {
  row: CourseOutcomeDraft;
  index: number;
  creatorUuid?: string;
  disabled: boolean;
  invalid: boolean;
  onBlur: () => void;
  onChange: (change: Partial<CourseOutcomeDraft>) => void;
  onRemove: () => void;
}) {
  const [linking, setLinking] = useState(false);
  const label = `Outcome ${index + 1}`;
  const needsSkill = Boolean(row.description.trim()) && !row.skill;

  return (
    <li className='space-y-3 rounded-lg border p-3'>
      <div className='flex items-center gap-2'>
        <span className='bg-primary/10 text-primary flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs font-semibold'>
          {index + 1}
        </span>
        <Input
          value={row.description}
          aria-label={label}
          aria-invalid={invalid}
          aria-describedby={invalid ? 'course-outcomes-error' : undefined}
          placeholder='Learners will be able to…'
          disabled={disabled}
          onBlur={onBlur}
          onChange={event => onChange({ description: event.target.value })}
        />
        <Button
          type='button'
          variant='ghost'
          size='icon'
          className='shrink-0'
          aria-label={`Remove outcome ${index + 1}`}
          disabled={disabled}
          onClick={onRemove}
        >
          <Trash2 className='text-destructive h-4 w-4' />
        </Button>
      </div>

      <div className='grid gap-3 sm:grid-cols-2 sm:pl-9'>
        <div className='min-w-0 space-y-1.5'>
          <p className='text-muted-foreground text-xs font-medium'>Competency</p>
          {row.skill ? (
            <Badge variant='secondary' className='max-w-full gap-1'>
              <span className='truncate'>{row.skill.name}</span>
              <button
                type='button'
                className='hover:text-foreground'
                aria-label={`Change the competency of outcome ${index + 1}`}
                disabled={disabled}
                onClick={() => onChange({ skill: null })}
              >
                <X className='size-3' />
              </button>
            </Badge>
          ) : (
            <SkillPicker
              disabled={disabled}
              placeholder='Choose a competency…'
              aria-label={`Competency for outcome ${index + 1}`}
              onPick={skill => onChange({ skill: { uuid: skill.uuid, name: skill.name } })}
            />
          )}
          {needsSkill && (
            <p className='text-destructive text-xs' role='alert'>
              Choose the competency this outcome builds.
            </p>
          )}
        </div>

        <div className='min-w-0 space-y-1.5'>
          <p className='text-muted-foreground text-xs font-medium'>Rubrics</p>
          <div className='flex flex-wrap items-center gap-1.5'>
            {row.rubrics.map(rubric => (
              <Badge key={rubric.uuid} variant='outline' className='max-w-full gap-1'>
                <span className='truncate'>{rubric.title}</span>
                <button
                  type='button'
                  className='hover:text-foreground'
                  aria-label={`Unlink ${rubric.title} from outcome ${index + 1}`}
                  disabled={disabled}
                  onClick={() =>
                    onChange({ rubrics: row.rubrics.filter(item => item.uuid !== rubric.uuid) })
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
                    selectedUuids={row.rubrics.map(rubric => rubric.uuid)}
                    label={label}
                    allowNone={false}
                    onSelect={rubric => {
                      if (rubric && !row.rubrics.some(item => item.uuid === rubric.uuid)) {
                        onChange({
                          rubrics: [...row.rubrics, { uuid: rubric.uuid, title: rubric.title }],
                        });
                      }
                      setLinking(false);
                    }}
                  />
                )}
              </PopoverContent>
            </Popover>
          </div>
        </div>
      </div>
    </li>
  );
}
