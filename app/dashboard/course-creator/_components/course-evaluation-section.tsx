'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpenCheck, ExternalLink, Link2, Lock, Pencil, Plus } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import Spinner from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { getErrorMessage } from '@/lib/error-utils';
import { STALE_TIMES } from '@/lib/query-client';
import {
  createMasterRubricMutation,
  getCourseAssessmentPreviewQueryKey,
  getCourseEvaluationOptions,
  getCourseEvaluationQueryKey,
  getCourseLearningOutcomesOptions,
  getCourseLearningOutcomesQueryKey,
  removeMasterRubricMutation,
  replaceCriterionCompetencyLinksMutation,
  updateRubricCriterionMutation,
  updateScoringLevelMutation,
} from '@/services/client/@tanstack/react-query.gen';
import type { CourseEvaluation } from '@/services/client/types.gen';

/** The evaluation read with every optional field settled, so the tables below never branch on undefined. */
export type EvaluationLevel = { uuid: string; name: string; points: number | null; levelOrder: number; passing: boolean };
export type EvaluationLink = {
  competencyUuid: string;
  competencyCode: string;
  competencyName: string;
  evidenceWeight: number;
  required: boolean;
  minimumPercentage: number | null;
};
export type EvaluationCriterion = {
  uuid: string;
  rubricUuid: string;
  code: string;
  name: string;
  description: string;
  observableEvidence: string;
  weightPercentage: number | null;
  minimumLevelOrder: number | null;
  displayOrder: number;
  descriptors: Record<string, string>;
  links: EvaluationLink[];
  taskUuids: string[];
};
export type EvaluationRubric = {
  uuid: string;
  number: number;
  title: string;
  versionNumber: number;
  latestVersionUuid: string | null;
  locked: boolean;
  competencyUuids: string[];
  levels: EvaluationLevel[];
  criteria: EvaluationCriterion[];
  weightTotal: number | null;
  tasks: { lineItemUuid: string; title: string; criteriaUuids: string[] }[];
};
export type EvaluationQuiz = {
  uuid: string;
  number: number;
  title: string;
  lessonUuid: string | null;
  lessonNumber: number | null;
  lessonTitle: string;
  questions: number;
  totalPoints: number | null;
  tasks: { lineItemUuid: string; title: string }[];
};

export function normalizeEvaluation(api: CourseEvaluation | undefined): EvaluationRubric[] {
  return (api?.rubrics ?? []).flatMap((rubric, index) =>
    rubric.uuid
      ? [
          {
            uuid: rubric.uuid,
            number: rubric.number ?? index + 1,
            title: rubric.title ?? 'Rubric',
            versionNumber: rubric.version_number ?? 1,
            latestVersionUuid: rubric.latest_version_uuid ?? null,
            locked: Boolean(rubric.locked),
            competencyUuids: rubric.competency_uuids ?? [],
            levels: (rubric.levels ?? []).flatMap(level =>
              level.uuid
                ? [
                    {
                      uuid: level.uuid,
                      name: level.name ?? '',
                      points: level.points ?? null,
                      levelOrder: level.level_order ?? 0,
                      passing: Boolean(level.is_passing),
                    },
                  ]
                : []
            ),
            criteria: (rubric.criteria ?? []).flatMap(criterion =>
              criterion.uuid
                ? [
                    {
                      uuid: criterion.uuid,
                      rubricUuid: rubric.uuid ?? '',
                      code: criterion.code ?? '',
                      name: criterion.name ?? 'Criterion',
                      description: criterion.description ?? '',
                      observableEvidence: criterion.observable_evidence ?? '',
                      weightPercentage: criterion.weight_percentage ?? null,
                      minimumLevelOrder: criterion.minimum_level_order ?? null,
                      displayOrder: criterion.display_order ?? 0,
                      descriptors: Object.fromEntries(
                        (criterion.descriptors ?? []).flatMap(d => (d.level_uuid ? [[d.level_uuid, d.description ?? '']] : []))
                      ),
                      links: (criterion.links ?? []).flatMap(link =>
                        link.competency_uuid
                          ? [
                              {
                                competencyUuid: link.competency_uuid,
                                competencyCode: link.competency_code ?? '',
                                competencyName: link.competency_name ?? 'Competency',
                                evidenceWeight: link.evidence_weight ?? 1,
                                required: Boolean(link.required),
                                minimumPercentage: link.minimum_percentage ?? null,
                              },
                            ]
                          : []
                      ),
                      taskUuids: criterion.task_uuids ?? [],
                    },
                  ]
                : []
            ),
            weightTotal: rubric.weight_total ?? null,
            tasks: (rubric.tasks ?? []).flatMap(task =>
              task.line_item_uuid
                ? [{ lineItemUuid: task.line_item_uuid, title: task.title ?? 'Task', criteriaUuids: task.criteria_uuids ?? [] }]
                : []
            ),
          },
        ]
      : []
  );
}

export function normalizeQuizzes(api: CourseEvaluation | undefined): EvaluationQuiz[] {
  return (api?.quizzes ?? []).flatMap((quiz, index) =>
    quiz.uuid
      ? [
          {
            uuid: quiz.uuid,
            number: quiz.number ?? index + 1,
            title: quiz.title ?? 'Quiz',
            lessonUuid: quiz.lesson_uuid ?? null,
            lessonNumber: quiz.lesson_number ?? null,
            lessonTitle: quiz.lesson_title ?? '',
            questions: quiz.questions ?? 0,
            totalPoints: quiz.total_points ?? null,
            tasks: (quiz.tasks ?? []).flatMap(task => (task.line_item_uuid ? [{ lineItemUuid: task.line_item_uuid, title: task.title ?? 'Task' }] : [])),
          },
        ]
      : []
  );
}

/** One request for the whole Evaluation step, shared with the task criteria picker on step 7. */
export function useCourseEvaluation(courseUuid?: string) {
  const query = useQuery({
    ...getCourseEvaluationOptions({ path: { courseUuid: courseUuid ?? '' } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
  });
  const failed = query.isError || Boolean(query.data?.error) || query.data?.success === false;
  const rubrics = useMemo(() => (failed ? [] : normalizeEvaluation(query.data?.data)), [failed, query.data]);
  const quizzes = useMemo(() => (failed ? [] : normalizeQuizzes(query.data?.data)), [failed, query.data]);
  return { query, failed, rubrics, quizzes };
}

type CompetencyOption = { uuid: string; code: string; name: string; threshold: number };

/**
 * Step 4 of the builder, the Evaluation step as in the studio: the course's master instruments, its
 * rubrics (numbered across the course, with criteria down and ratings across, each criterion's grading
 * weight, minimum rating and the competencies it gives evidence for) and its quizzes, which need no
 * rubric. A rubric can be added here and linked to the competencies it shows; a task starts from a
 * criterion's links when it picks the criterion on step 7.
 */
export function CourseEvaluationSection({ courseUuid }: { courseUuid?: string }) {
  const client = useQueryClient();
  const { query, failed, rubrics, quizzes } = useCourseEvaluation(courseUuid);
  const outcomesQuery = useQuery({
    ...getCourseLearningOutcomesOptions({ path: { uuid: courseUuid ?? '' } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
  });
  const competencies = useMemo(
    () =>
      (outcomesQuery.data?.data?.competencies ?? []).flatMap(competency =>
        competency.uuid && competency.name
          ? [{ uuid: competency.uuid, code: competency.code ?? '', name: competency.name, threshold: competency.attainment_threshold_percentage ?? 70 }]
          : []
      ),
    [outcomesQuery.data]
  );
  const [tab, setTab] = useState('masters');
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState('');
  const allCriteria = useMemo(() => rubrics.flatMap(rubric => rubric.criteria.map(criterion => ({ rubric, criterion }))), [rubrics]);
  const remove = useMutation(removeMasterRubricMutation());

  const q = search.trim().toLowerCase();
  const instruments = useMemo(
    () => [
      ...rubrics.map(rubric => ({ key: rubric.uuid, kind: 'rubric' as const, label: `Rubric ${rubric.number}`, title: rubric.title, sub: `v${rubric.versionNumber} · ${rubric.tasks.length} ${rubric.tasks.length === 1 ? 'task' : 'tasks'}${rubric.competencyUuids.length ? '' : ' · no competency links'}` })),
      ...quizzes.map(quiz => ({ key: quiz.uuid, kind: 'quiz' as const, label: `Quiz ${quiz.number}`, title: quiz.title, sub: `${quiz.lessonNumber != null ? `Lesson ${quiz.lessonNumber}` : quiz.lessonTitle} · ${quiz.tasks.length} ${quiz.tasks.length === 1 ? 'task' : 'tasks'}` })),
    ],
    [rubrics, quizzes]
  );
  const shown = instruments.filter(item => !q || `${item.label} ${item.title} ${item.kind}`.toLowerCase().includes(q));
  const current = instruments.find(item => item.key === selected) ?? shown[0] ?? instruments[0];
  const currentRubric = current?.kind === 'rubric' ? rubrics.find(rubric => rubric.uuid === current.key) : undefined;
  const currentQuiz = current?.kind === 'quiz' ? quizzes.find(quiz => quiz.uuid === current.key) : undefined;

  const refresh = async () => {
    if (!courseUuid) return;
    await Promise.all([
      client.invalidateQueries({ queryKey: getCourseEvaluationQueryKey({ path: { courseUuid } }) }),
      client.invalidateQueries({ queryKey: getCourseLearningOutcomesQueryKey({ path: { uuid: courseUuid } }) }),
      client.invalidateQueries({ queryKey: getCourseAssessmentPreviewQueryKey({ path: { courseUuid } }) }),
    ]);
  };
  const removeRubric = async (rubric: EvaluationRubric) => {
    if (!courseUuid) return;
    try {
      const response = await remove.mutateAsync({ path: { courseUuid, rubricUuid: rubric.uuid } });
      if (response.error || response.success === false) throw new Error(getErrorMessage(response, 'Could not remove the rubric.'));
      toast.success(`${rubric.title} taken out of this course. It stays in the library.`);
      setSelected(null);
      await refresh();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not remove the rubric.'));
    }
  };

  return (
    <Card>
      <CardHeader className='flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between'>
        <div className='flex items-start gap-2'>
          <BookOpenCheck className='text-primary mt-0.5 h-4 w-4 shrink-0' />
          <div className='space-y-1'>
            <CardTitle className='text-base'>Evaluation</CardTitle>
            <CardDescription>
              The master instruments: rubrics, numbered across the course, that set the criteria and standards, and quizzes, which need
              no rubric. Each task then selects the criteria that apply and how much each one counts. A criterion&apos;s competency links
              are what a task starts with when it picks the criterion.
            </CardDescription>
          </div>
        </div>
        <Button asChild type='button' variant='outline' size='sm'>
          <Link href='/dashboard/course-creator/rubrics'>
            Open rubric library
            <ExternalLink className='h-3.5 w-3.5' />
          </Link>
        </Button>
      </CardHeader>
      <CardContent>
        {!courseUuid ? null : query.isLoading ? (
          <div className='space-y-2' aria-busy='true'>
            <Skeleton className='h-14 w-full' />
            <Skeleton className='h-14 w-full' />
          </div>
        ) : failed ? (
          <EmptyState
            variant='compact'
            title='Could not load the evaluation'
            description={getErrorMessage(query.error ?? query.data, 'Try again in a moment.')}
            action={
              <Button type='button' variant='outline' size='sm' onClick={() => void query.refetch()}>
                Try again
              </Button>
            }
          />
        ) : (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className='flex-wrap'>
              <TabsTrigger value='masters'>Master rubrics and quizzes</TabsTrigger>
              <TabsTrigger value='criteria'>Criteria and competencies</TabsTrigger>
            </TabsList>
            <TabsContent value='masters'>
              {instruments.length === 0 ? (
                <EmptyState
                  variant='compact'
                  title='No master instruments yet'
                  description='A master instrument is a rubric or quiz you can reuse across tasks. Add a rubric here; quizzes are built in the Lessons step and appear here.'
                  action={
                    <Button type='button' size='sm' disabled={competencies.length === 0} onClick={() => setAdding(true)}>
                      <Plus className='h-3.5 w-3.5' /> Add rubric
                    </Button>
                  }
                />
              ) : (
                <div className='grid gap-4 lg:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]'>
                  <div className='space-y-2'>
                    <Input type='search' placeholder='Search instruments' aria-label='Search instruments' value={search} onChange={event => setSearch(event.target.value)} />
                    <ul className='divide-y rounded-md border' aria-label='Master instruments'>
                      {shown.map(item => (
                        <li key={item.key}>
                          <button
                            type='button'
                            aria-pressed={current?.key === item.key}
                            onClick={() => setSelected(item.key)}
                            className={`w-full px-3 py-2 text-left text-sm ${current?.key === item.key ? 'bg-primary/5' : 'hover:bg-muted'}`}
                          >
                            <span className='text-muted-foreground block text-xs'>{item.label}</span>
                            <span className='block font-medium'>{item.title}</span>
                            <span className='text-muted-foreground block text-xs'>{item.sub}</span>
                          </button>
                        </li>
                      ))}
                      {shown.length === 0 && <li className='text-muted-foreground px-3 py-2 text-sm'>Nothing matches.</li>}
                    </ul>
                    <Button type='button' variant='outline' size='sm' className='w-full' disabled={competencies.length === 0} onClick={() => setAdding(true)}>
                      <Plus className='h-3.5 w-3.5' /> Add rubric
                    </Button>
                    {competencies.length === 0 && <p className='text-muted-foreground text-xs'>Add competencies first; a rubric gives evidence for them.</p>}
                  </div>
                  <div className='min-w-0 space-y-5'>
                    {currentRubric && (
                      <>
                        <MasterRubric courseUuid={courseUuid} rubric={currentRubric} competencies={competencies} />
                        <RubricEvidenceSummary rubric={currentRubric} />
                        <div className='flex flex-wrap items-center justify-between gap-2 border-t pt-3'>
                          <p className='text-muted-foreground text-xs'>
                            {currentRubric.tasks.length
                              ? `Used by ${currentRubric.tasks.map(task => task.title).join(', ')}.`
                              : 'No task uses this rubric yet.'}
                          </p>
                          <Button
                            type='button'
                            variant='outline'
                            size='sm'
                            disabled={remove.isPending || currentRubric.tasks.length > 0}
                            title={currentRubric.tasks.length > 0 ? 'A task marks against it; change the task first' : undefined}
                            onClick={() => void removeRubric(currentRubric)}
                          >
                            {remove.isPending ? <Spinner /> : null}
                            Remove from this course
                          </Button>
                        </div>
                      </>
                    )}
                    {currentQuiz && <QuizInstrument quiz={currentQuiz} />}
                  </div>
                </div>
              )}
            </TabsContent>
            <TabsContent value='criteria'>
              <p className='text-muted-foreground mb-2 text-sm'>
                Criteria are the evidence that a learner has a competency. A competency may need several. These links drive the
                automatic matching in assessment tasks.
              </p>
              {allCriteria.length === 0 ? (
                <EmptyState variant='compact' title='No criteria yet' description='Criteria are added inside a rubric.' />
              ) : (
                <div className='overflow-x-auto rounded-md border'>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className='w-20'>Criterion ID</TableHead>
                        <TableHead>Evaluation criterion</TableHead>
                        <TableHead>Linked competency</TableHead>
                        <TableHead>In rubric</TableHead>
                        <TableHead className='text-right'>In tasks</TableHead>
                        <TableHead className='w-40' />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {allCriteria.map(({ rubric, criterion }) => (
                        <TableRow key={criterion.uuid}>
                          <TableCell className='font-mono text-xs whitespace-nowrap'>{criterion.code}</TableCell>
                          <TableCell className='whitespace-normal'>
                            <p className='font-medium'>{criterion.name}</p>
                            <p className='text-muted-foreground text-xs'>0 to {Math.max(rubric.levels.length - 1, 0)}</p>
                          </TableCell>
                          <TableCell className='whitespace-normal text-xs'>
                            {criterion.links.length ? (
                              criterion.links.map(link => `${link.competencyCode} ${link.competencyName}`).join(', ')
                            ) : (
                              <Badge variant='outlineWarning'>Not linked</Badge>
                            )}
                          </TableCell>
                          <TableCell className='text-xs'>
                            Rubric {rubric.number} · {rubric.title} v{rubric.versionNumber}
                          </TableCell>
                          <TableCell className='text-right'>{criterion.taskUuids.length}</TableCell>
                          <TableCell>
                            <div className='flex flex-wrap gap-1'>
                              <LinkEditor courseUuid={courseUuid} criterion={criterion} competencies={competencies} />
                              <CriterionEditor rubric={rubric} criterion={criterion} courseUuid={courseUuid} />
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </TabsContent>
          </Tabs>
        )}
        {adding && courseUuid && (
          <AddRubricDialog
            courseUuid={courseUuid}
            competencies={competencies}
            onClose={() => setAdding(false)}
            onAdded={async uuid => {
              setAdding(false);
              setSelected(uuid);
              setTab('masters');
              await refresh();
            }}
          />
        )}
      </CardContent>
    </Card>
  );
}

/** What the rubric gives evidence for: each criterion, its competencies, weight, minimum and observable evidence. */
function RubricEvidenceSummary({ rubric }: { rubric: EvaluationRubric }) {
  if (rubric.criteria.length === 0) {
    return (
      <p className='text-muted-foreground text-sm'>
        No criteria yet. Add the first thing you will observe in the rubric library, then link it to a competency here.
      </p>
    );
  }
  return (
    <div className='space-y-1'>
      <p className='text-sm font-medium'>What this rubric gives evidence for</p>
      <div className='overflow-x-auto rounded-md border'>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Criterion</TableHead>
              <TableHead>Competency</TableHead>
              <TableHead className='text-right'>Weight</TableHead>
              <TableHead>Observable evidence</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rubric.criteria.map(criterion => (
              <TableRow key={criterion.uuid}>
                <TableCell className='whitespace-normal'>
                  <span className='text-muted-foreground mr-1 font-mono text-xs'>{criterion.code}</span>
                  {criterion.name}
                </TableCell>
                <TableCell className='whitespace-normal text-xs'>
                  {criterion.links.length ? criterion.links.map(link => link.competencyName).join(', ') : <span className='text-muted-foreground'>No competency yet</span>}
                </TableCell>
                <TableCell className='text-right text-xs'>
                  {criterion.weightPercentage != null ? `${criterion.weightPercentage}%` : '–'}
                  {criterion.minimumLevelOrder != null && (
                    <span className='text-muted-foreground block'>min {rubric.levels.find(level => level.levelOrder === criterion.minimumLevelOrder)?.name ?? criterion.minimumLevelOrder}</span>
                  )}
                </TableCell>
                <TableCell className='whitespace-normal text-xs'>{criterion.observableEvidence || <span className='text-muted-foreground'>–</span>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

/** A quiz as a master instrument: where it lives, what it holds, and the tasks marked with it. */
function QuizInstrument({ quiz }: { quiz: EvaluationQuiz }) {
  return (
    <section className='space-y-3'>
      <div>
        <p className='font-semibold'>
          {quiz.title} <span className='text-muted-foreground font-normal'>Quiz {quiz.number}</span>
        </p>
        <p className='text-muted-foreground text-xs'>
          {quiz.lessonNumber != null ? `Lesson ${quiz.lessonNumber}: ` : ''}
          {quiz.lessonTitle} · {quiz.questions} {quiz.questions === 1 ? 'question' : 'questions'}
          {quiz.totalPoints != null ? ` · ${quiz.totalPoints} points` : ''}
        </p>
      </div>
      <p className='text-sm'>A quiz is marked by its questions; it needs no rubric. Its evidence comes from the task&apos;s own mark.</p>
      <p className='text-muted-foreground text-xs'>
        {quiz.tasks.length ? `Used by ${quiz.tasks.map(task => task.title).join(', ')}.` : 'No task uses this quiz yet. Add a quiz task in the Assessment tasks step and choose it.'}
      </p>
      <p className='text-muted-foreground text-xs'>Questions are edited in the Lessons step.</p>
    </section>
  );
}

/** The studio's "Add a master instrument": a rubric with its title and the competencies it gives evidence for. */
function AddRubricDialog({
  courseUuid,
  competencies,
  onClose,
  onAdded,
}: {
  courseUuid: string;
  competencies: CompetencyOption[];
  onClose: () => void;
  onAdded: (rubricUuid: string) => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const create = useMutation(createMasterRubricMutation());
  const problem = title.trim() === '' ? 'Give the rubric a name.' : chosen.length === 0 ? 'Choose at least one competency it gives evidence for.' : null;
  const submit = async () => {
    if (problem) return;
    try {
      const response = await create.mutateAsync({
        path: { courseUuid },
        body: { title: title.trim(), description: description.trim() || undefined, competency_uuids: chosen },
      });
      if (response.error || response.success === false || !response.data) throw new Error(getErrorMessage(response, 'Could not add the rubric.'));
      const made = (response.data.rubrics ?? []).find(rubric => rubric.title === title.trim() && !(rubric.criteria ?? []).length);
      toast.success('Rubric added with the default rating scale. Add its criteria in the library, then link them here.');
      await onAdded(made?.uuid ?? '');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not add the rubric.'));
    }
  };
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='sm:max-w-lg'>
        <DialogHeader>
          <DialogTitle>Add a master rubric</DialogTitle>
          <DialogDescription>
            A rubric you can reuse across tasks. It starts with the five-level scale (Not demonstrated to Advanced); add its criteria in the
            library and link each to the competency it shows.
          </DialogDescription>
        </DialogHeader>
        <div className='space-y-3'>
          <div className='space-y-1.5'>
            <Label htmlFor='rubric-title'>Name</Label>
            <Input id='rubric-title' value={title} onChange={event => setTitle(event.target.value)} />
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='rubric-description'>Description</Label>
            <Textarea id='rubric-description' rows={2} value={description} onChange={event => setDescription(event.target.value)} />
          </div>
          <fieldset className='space-y-1'>
            <legend className='text-sm font-medium'>Gives evidence for</legend>
            {competencies.map(competency => (
              <label key={competency.uuid} className='flex items-center gap-2 text-sm'>
                <Checkbox
                  checked={chosen.includes(competency.uuid)}
                  aria-label={competency.name}
                  onCheckedChange={checked => setChosen(current => (checked === true ? [...new Set([...current, competency.uuid])] : current.filter(uuid => uuid !== competency.uuid)))}
                />
                <span className='text-muted-foreground font-mono text-xs'>{competency.code}</span>
                {competency.name}
              </label>
            ))}
          </fieldset>
        </div>
        <DialogFooter>
          {problem && <p className='text-destructive mr-auto text-xs'>{problem}</p>}
          <Button type='button' variant='outline' onClick={onClose}>
            Cancel
          </Button>
          <Button type='button' disabled={create.isPending || Boolean(problem)} onClick={() => void submit()}>
            {create.isPending ? <Spinner /> : null}
            Add rubric
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


function MasterRubric({
  courseUuid,
  rubric,
  competencies,
}: {
  courseUuid: string;
  rubric: EvaluationRubric;
  competencies: CompetencyOption[];
}) {
  const weightTotal = rubric.weightTotal;
  const balanced = weightTotal != null && Math.abs(weightTotal - 100) < 0.005;
  const linking = competencies.filter(c => rubric.competencyUuids.includes(c.uuid));
  return (
    <section className='space-y-2'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='min-w-0'>
          <p className='font-semibold'>
            <span className='text-muted-foreground font-normal'>Rubric {rubric.number} · </span>
            {rubric.title} <span className='text-muted-foreground font-normal'>v{rubric.versionNumber}</span>
          </p>
          <p className='text-muted-foreground text-xs'>
            {linking.length ? `Evidence for ${linking.map(c => c.name).join(', ')}` : 'No competency links this rubric'}
            {' · '}
            {rubric.tasks.length} task{rubric.tasks.length === 1 ? '' : 's'} mark against it
          </p>
        </div>
        <div className='flex flex-wrap items-center gap-1.5'>
          {rubric.locked && (
            <Badge variant='outline' className='gap-1'>
              <Lock className='h-3 w-3' /> In use · frozen
            </Badge>
          )}
          {rubric.latestVersionUuid && <Badge variant='outlineWarning'>Newer version exists</Badge>}
          <Button asChild type='button' variant='ghost' size='sm'>
            <Link href={`/dashboard/course-creator/rubrics?rubric=${rubric.uuid}`}>Open in library</Link>
          </Button>
        </div>
      </div>
      <div className='overflow-x-auto rounded-md border'>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className='min-w-48'>Criterion</TableHead>
              <TableHead className='min-w-56'>Grading and evidence</TableHead>
              {rubric.levels.map(level => (
                <TableHead key={level.uuid} className='min-w-40 text-xs'>
                  {level.levelOrder} · {level.name}
                  {level.points != null && <span className='text-muted-foreground'> ({level.points} pts)</span>}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rubric.criteria.map(criterion => (
              <TableRow key={criterion.uuid}>
                <TableCell className='whitespace-normal align-top'>
                  <p className='text-muted-foreground font-mono text-xs'>{criterion.code}</p>
                  <p className='font-medium'>{criterion.name}</p>
                  {criterion.observableEvidence && (
                    <p className='text-muted-foreground text-xs'>{criterion.observableEvidence}</p>
                  )}
                  <div className='mt-1'>
                    <CriterionEditor rubric={rubric} criterion={criterion} courseUuid={courseUuid} />
                  </div>
                </TableCell>
                <TableCell className='whitespace-normal align-top text-xs'>
                  <p>
                    Grading weight <b>{criterion.weightPercentage != null ? `${criterion.weightPercentage}%` : 'not set'}</b>
                  </p>
                  <p>
                    Minimum{' '}
                    <b>
                      {criterion.minimumLevelOrder != null
                        ? `at least ${rubric.levels.find(l => l.levelOrder === criterion.minimumLevelOrder)?.name ?? `level ${criterion.minimumLevelOrder}`}`
                        : 'none'}
                    </b>
                  </p>
                  <div className='mt-1 flex flex-wrap items-center gap-1'>
                    {criterion.links.map(link => (
                      <Badge key={link.competencyUuid} variant={link.required ? 'default' : 'secondary'} className='max-w-full'>
                        <span className='truncate'>
                          {link.competencyName} ×{link.evidenceWeight}
                          {link.minimumPercentage != null ? ` ≥${link.minimumPercentage}%` : ''}
                        </span>
                      </Badge>
                    ))}
                    {criterion.links.length === 0 && <span className='text-muted-foreground'>No competency evidence</span>}
                    <LinkEditor courseUuid={courseUuid} criterion={criterion} competencies={competencies} />
                  </div>
                </TableCell>
                {rubric.levels.map(level => {
                  // Levels may run either way (Excellent first or last), so "at least the minimum" compares points.
                  const floor = rubric.levels.find(l => l.levelOrder === criterion.minimumLevelOrder);
                  const meets = floor != null && (level.points ?? 0) >= (floor.points ?? 0);
                  return (
                    <TableCell
                      key={level.uuid}
                      className={`whitespace-normal align-top text-xs ${meets ? 'bg-success/10' : ''}`}
                    >
                      {criterion.descriptors[level.uuid] || <span className='text-muted-foreground italic'>No descriptor</span>}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className={`text-xs ${balanced || weightTotal == null ? 'text-muted-foreground' : 'text-warning'}`}>
        {weightTotal == null
          ? 'No master grading weights set: a task shares its criteria equally until you give it weights.'
          : balanced
            ? 'Grading weights total 100%.'
            : `Grading weights total ${weightTotal}%. ${weightTotal < 100 ? `Add ${Math.round((100 - weightTotal) * 100) / 100}%.` : `Remove ${Math.round((weightTotal - 100) * 100) / 100}%.`}`}
      </p>
      {rubric.tasks.length > 0 && (
        <p className='text-muted-foreground text-xs'>
          Task rubrics drawn from it:{' '}
          {rubric.tasks
            .map(task => `${task.title} (${task.criteriaUuids.length || rubric.criteria.length} of ${rubric.criteria.length} criteria)`)
            .join(', ')}
          .
        </p>
      )}
    </section>
  );
}

/** Edits a criterion's observable evidence, master grading weight and minimum rating. */
function CriterionEditor({ rubric, criterion, courseUuid }: { rubric: EvaluationRubric; criterion: EvaluationCriterion; courseUuid: string }) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [observable, setObservable] = useState(criterion.observableEvidence);
  const [weight, setWeight] = useState(criterion.weightPercentage != null ? String(criterion.weightPercentage) : '');
  const [minimum, setMinimum] = useState(criterion.minimumLevelOrder != null ? String(criterion.minimumLevelOrder) : 'none');
  const [labels, setLabels] = useState<Record<string, string>>(() =>
    Object.fromEntries(rubric.levels.map(level => [level.uuid, level.name]))
  );
  const update = useMutation(updateRubricCriterionMutation());
  const renameLevel = useMutation(updateScoringLevelMutation());
  const weightOk = weight.trim() === '' || (Number(weight) >= 0 && Number(weight) <= 100);
  const labelsOk = rubric.levels.every(level => (labels[level.uuid] ?? '').trim() !== '');
  const save = async () => {
    try {
      // The labels are the rubric's rating scale, so a rename writes to the rubric's levels.
      for (const level of rubric.levels) {
        const name = (labels[level.uuid] ?? '').trim();
        if (!name || name === level.name) continue;
        const renamed = await renameLevel.mutateAsync({
          path: { rubricUuid: rubric.uuid, levelUuid: level.uuid },
          body: {
            rubric_uuid: rubric.uuid,
            name,
            points: level.points ?? 0,
            level_order: level.levelOrder,
            is_passing: level.passing,
          },
        });
        if (renamed.error || renamed.success === false) {
          throw new Error(getErrorMessage(renamed, `Could not rename the "${level.name}" rating.`));
        }
      }
      const response = await update.mutateAsync({
        path: { rubricUuid: rubric.uuid, criteriaUuid: criterion.uuid },
        body: {
          rubric_uuid: rubric.uuid,
          component_name: criterion.name,
          description: criterion.description || undefined,
          display_order: criterion.displayOrder || 1,
          observable_evidence: observable.trim() || undefined,
          weight_percentage: weight.trim() === '' ? undefined : Number(weight),
          minimum_level_order: minimum === 'none' ? undefined : Number(minimum),
        },
      });
      if (response.error || response.success === false) throw new Error(getErrorMessage(response, 'Could not save the criterion.'));
      await client.invalidateQueries({ queryKey: getCourseEvaluationQueryKey({ path: { courseUuid } }) });
      await client.invalidateQueries({ queryKey: getCourseAssessmentPreviewQueryKey({ path: { courseUuid } }) });
      toast.success('Criterion saved.');
      setOpen(false);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not save the criterion.'));
    }
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type='button' variant='outline' size='sm' className='h-7' disabled={rubric.locked} title={rubric.locked ? 'Frozen: graded work or a published course refers to this version. Create a new version in the library.' : undefined}>
          <Pencil className='h-3 w-3' />
          Edit
        </Button>
      </PopoverTrigger>
      <PopoverContent align='start' collisionPadding={16} className='w-80 max-w-[calc(100vw-2rem)] max-h-[var(--radix-popover-content-available-height)] space-y-3 overflow-y-auto p-3'>
        <p className='text-sm font-medium'>{criterion.name}</p>
        <div className='space-y-1'>
          <Label htmlFor={`observable-${criterion.uuid}`} className='text-xs'>
            Observable evidence
          </Label>
          <Textarea
            id={`observable-${criterion.uuid}`}
            rows={2}
            maxLength={1000}
            placeholder='What a learner visibly does when they meet this'
            value={observable}
            onChange={event => setObservable(event.target.value)}
          />
        </div>
        <div className='grid grid-cols-2 gap-2'>
          <div className='space-y-1'>
            <Label htmlFor={`weight-${criterion.uuid}`} className='text-xs'>
              Grading weight (%)
            </Label>
            <Input
              id={`weight-${criterion.uuid}`}
              type='number'
              min={0}
              max={100}
              step={0.01}
              value={weight}
              aria-invalid={!weightOk}
              onChange={event => setWeight(event.target.value)}
            />
          </div>
          <div className='space-y-1'>
            <Label htmlFor={`minimum-${criterion.uuid}`} className='text-xs'>
              Minimum rating
            </Label>
            <Select value={minimum} onValueChange={setMinimum}>
              <SelectTrigger id={`minimum-${criterion.uuid}`} className='w-full'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='none'>No minimum</SelectItem>
                {rubric.levels.map(level => (
                  <SelectItem key={level.uuid} value={String(level.levelOrder)}>
                    At least {level.name}
                    {level.points != null ? ` (${level.points} pts)` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <p className='text-muted-foreground text-xs'>
          All criteria in the rubric total 100%. Tasks that already chose their criteria keep their own weights.
        </p>
        <div className='space-y-1.5'>
          <p className='text-xs font-medium'>Rating labels</p>
          {[...rubric.levels]
            .sort((a, b) => a.levelOrder - b.levelOrder)
            .map(level => (
              <div key={level.uuid} className='flex items-center gap-2'>
                <span className='text-muted-foreground w-14 shrink-0 text-right text-xs'>
                  {level.points != null ? `${level.points} pts` : level.levelOrder}
                </span>
                <Input
                  aria-label={`Label for the ${level.points != null ? `${level.points}-point` : `#${level.levelOrder}`} rating`}
                  maxLength={100}
                  value={labels[level.uuid] ?? ''}
                  aria-invalid={(labels[level.uuid] ?? '').trim() === ''}
                  onChange={event => setLabels(current => ({ ...current, [level.uuid]: event.target.value }))}
                />
              </div>
            ))}
          <p className='text-muted-foreground text-xs'>
            The labels are the rubric&apos;s rating scale, so a change shows on every criterion in {rubric.title}.
          </p>
        </div>
        <div className='flex justify-end'>
          <Button
            type='button'
            size='sm'
            disabled={update.isPending || renameLevel.isPending || !weightOk || !labelsOk}
            onClick={() => void save()}
          >
            {update.isPending || renameLevel.isPending ? <Spinner /> : null}
            Save
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

type LinkDraft = { on: boolean; weight: string; required: boolean; minimum: string };

/** Which competencies a criterion gives evidence for, with the defaults a task starts with. */
function LinkEditor({
  courseUuid,
  criterion,
  competencies,
}: {
  courseUuid: string;
  criterion: EvaluationCriterion;
  competencies: CompetencyOption[];
}) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Record<string, LinkDraft>>(() =>
    Object.fromEntries(
      competencies.map(competency => {
        const link = criterion.links.find(item => item.competencyUuid === competency.uuid);
        return [
          competency.uuid,
          {
            on: Boolean(link),
            weight: link ? String(link.evidenceWeight) : '1',
            required: link?.required ?? false,
            minimum: link?.minimumPercentage != null ? String(link.minimumPercentage) : '',
          },
        ];
      })
    )
  );
  const replace = useMutation(replaceCriterionCompetencyLinksMutation());
  const patch = (uuid: string, change: Partial<LinkDraft>) =>
    setDraft(current => ({ ...current, [uuid]: { ...(current[uuid] ?? { on: false, weight: '1', required: false, minimum: '' }), ...change } }));
  const valid = Object.values(draft).every(
    row => !row.on || (Number(row.weight) > 0 && (row.minimum.trim() === '' || (Number(row.minimum) >= 0 && Number(row.minimum) <= 100)))
  );
  const save = async () => {
    try {
      const response = await replace.mutateAsync({
        path: { courseUuid, criteriaUuid: criterion.uuid },
        body: {
          links: competencies
            .filter(competency => draft[competency.uuid]?.on)
            .map(competency => {
              const row = draft[competency.uuid] as LinkDraft;
              return {
                competency_uuid: competency.uuid,
                evidence_weight: Number(row.weight),
                required: row.required,
                minimum_percentage: row.minimum.trim() === '' ? undefined : Number(row.minimum),
              };
            }),
        },
      });
      if (response.error || response.success === false) throw new Error(getErrorMessage(response, 'Could not save the links.'));
      await Promise.all([
        client.invalidateQueries({ queryKey: getCourseEvaluationQueryKey({ path: { courseUuid } }) }),
        client.invalidateQueries({ queryKey: getCourseAssessmentPreviewQueryKey({ path: { courseUuid } }) }),
      ]);
      toast.success(`${criterion.name}: links saved.`);
      setOpen(false);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not save the links.'));
    }
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type='button' variant='outline' size='sm' className='h-7' disabled={competencies.length === 0}>
          <Link2 className='h-3 w-3' />
          {criterion.links.length ? 'Edit links' : 'Link'}
        </Button>
      </PopoverTrigger>
      <PopoverContent align='start' collisionPadding={16} className='w-96 max-w-[calc(100vw-2rem)] max-h-[var(--radix-popover-content-available-height)] space-y-3 overflow-y-auto p-3'>
        <div>
          <p className='text-sm font-medium'>What does {criterion.name} show?</p>
          <p className='text-muted-foreground text-xs'>
            Tasks you set up from now on start with these links. Tasks already set up keep theirs until you
            choose their criteria again.
          </p>
        </div>
        <ul className='space-y-2'>
          {competencies.map(competency => {
            const row = draft[competency.uuid] ?? { on: false, weight: '1', required: false, minimum: '' };
            return (
              <li key={competency.uuid} className='space-y-1.5 rounded-md border p-2'>
                <label className='flex items-center gap-2 text-sm'>
                  <Checkbox checked={row.on} onCheckedChange={checked => patch(competency.uuid, { on: checked === true })} />
                  <span className='text-muted-foreground font-mono text-xs'>{competency.code}</span>
                  <span className='min-w-0 truncate'>{competency.name}</span>
                </label>
                {row.on && (
                  <div className='grid grid-cols-[5rem_6rem_1fr] items-center gap-2 pl-6 text-xs'>
                    <label className='space-y-0.5'>
                      <span className='text-muted-foreground'>Weight</span>
                      <Input type='number' min={0.01} step={0.01} className='h-7' value={row.weight} onChange={event => patch(competency.uuid, { weight: event.target.value })} />
                    </label>
                    <label className='space-y-0.5'>
                      <span className='text-muted-foreground'>Min %</span>
                      <Input type='number' min={0} max={100} className='h-7' placeholder={String(competency.threshold)} value={row.minimum} onChange={event => patch(competency.uuid, { minimum: event.target.value })} />
                    </label>
                    <label className='flex items-center gap-1.5 pt-4'>
                      <Checkbox checked={row.required} onCheckedChange={checked => patch(competency.uuid, { required: checked === true })} />
                      Required
                    </label>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p className='text-muted-foreground text-xs'>
          Evidence weights are relative numbers that decide only the competency; a source minimum left empty
          inherits the competency threshold.
        </p>
        <div className='flex justify-end'>
          <Button type='button' size='sm' disabled={replace.isPending || !valid} onClick={() => void save()}>
            {replace.isPending ? <Spinner /> : null}
            Save links
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
