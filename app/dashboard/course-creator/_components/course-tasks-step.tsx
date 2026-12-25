'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { SimpleEditor } from '@/components/tiptap-templates/simple/simple-editor-lazy';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import Spinner from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getErrorMessage } from '@/lib/error-utils';
import { STALE_TIMES } from '@/lib/query-client';
import {
  createCourseTaskMutation,
  deleteCourseTaskMutation,
  getCourseAssessmentPreviewQueryKey,
  getCourseAssessmentsOptions,
  getCourseEvaluationPlanQueryKey,
  getCourseLearningOutcomesOptions,
  getLineItemsOptions,
  getLineItemsQueryKey,
  listCourseTasksOptions,
  listCourseTasksQueryKey,
  updateCourseTaskMutation,
} from '@/services/client/@tanstack/react-query.gen';
import type { CourseAssessment, CourseTask, CourseTaskRequest } from '@/services/client/types.gen';
import { CourseTaskInstrumentForm } from './course-task-instrument-form';

export type TaskLesson = { uuid: string; title?: string | null; lesson_number?: number | null };

type Submission = NonNullable<CourseTaskRequest['submission_type']>;

const SUBMISSION_LABEL: Record<string, string> = {
  audio: 'Audio recording',
  video: 'Video recording',
  file: 'Document or file',
  observation: 'Observed by instructor',
  quiz: 'Online quiz',
};

const pct = (value: number | null | undefined) => (value == null ? '–' : `${value}%`);
/** The calendar date of a due moment; the client may hand it over parsed as a Date. */
const dateOnly = (value: Date | string | null | undefined) =>
  value instanceof Date ? value.toISOString().slice(0, 10) : value ? String(value).slice(0, 10) : '';
/** "AT-03 · title", unless the title already starts with its code. */
export const taskLabel = (task: { code?: string; title?: string }) =>
  task.title && task.code && task.title.startsWith(task.code) ? task.title : `${task.code ?? ''} · ${task.title ?? ''}`.replace(/^ · /, '');

function useCourseTasks(courseUuid: string) {
  return useQuery({
    ...listCourseTasksOptions({ path: { courseUuid } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
  });
}

function useGradableComponents(courseUuid: string) {
  const query = useQuery({
    ...getCourseAssessmentsOptions({ path: { courseUuid }, query: { pageable: {} } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
  });
  const components = useMemo(() => {
    // The list is paged: the rows sit under `content`.
    const data = query.data?.data as { content?: CourseAssessment[] } | CourseAssessment[] | undefined;
    const rows = Array.isArray(data) ? data : (data?.content ?? []);
    return rows.filter(
      (component): component is CourseAssessment & { uuid: string } => Boolean(component.uuid) && !component.sync_class_attendance
    );
  }, [query.data]);
  return { query, components };
}

async function invalidateTasks(client: ReturnType<typeof useQueryClient>, courseUuid: string, componentUuids: string[]) {
  await Promise.all([
    client.invalidateQueries({ queryKey: listCourseTasksQueryKey({ path: { courseUuid } }) }),
    client.invalidateQueries({ queryKey: getCourseAssessmentPreviewQueryKey({ path: { courseUuid } }) }),
    client.invalidateQueries({ queryKey: getCourseEvaluationPlanQueryKey({ path: { courseUuid } }) }),
    ...componentUuids.map(assessmentUuid => client.invalidateQueries({ queryKey: getLineItemsQueryKey({ path: { courseUuid, assessmentUuid } }) })),
  ]);
}

/**
 * Step 7 of the builder as in the studio: every lesson with its assessment tasks (what each one
 * assesses, its component, its share of the course, instrument, evidence links and status), grouped
 * by lesson or by component, with an Add task dialog that creates the task and opens its detail.
 */
export function CourseTasksStep({ courseUuid, lessons, disabled }: { courseUuid: string; lessons: TaskLesson[]; disabled?: boolean }) {
  const [openTask, setOpenTask] = useState<{ uuid: string; tab: string } | null>(null);
  const [adding, setAdding] = useState<string | null | false>(false);
  const [search, setSearch] = useState('');
  const [groupBy, setGroupBy] = useState<'lesson' | 'component'>('lesson');
  const [show, setShow] = useState<'all' | 'fix' | 'ok' | 'none'>('all');
  const tasksQuery = useCourseTasks(courseUuid);
  const { components } = useGradableComponents(courseUuid);
  const tasks = useMemo(() => (tasksQuery.data?.data ?? []) as CourseTask[], [tasksQuery.data]);
  const sortedLessons = useMemo(() => [...lessons].sort((a, b) => (a.lesson_number ?? 0) - (b.lesson_number ?? 0)), [lessons]);

  if (openTask) {
    return (
      <TaskDetail
        courseUuid={courseUuid}
        taskUuid={openTask.uuid}
        initialTab={openTask.tab}
        lessons={sortedLessons}
        disabled={disabled}
        onBack={() => setOpenTask(null)}
      />
    );
  }

  const q = search.trim().toLowerCase();
  const hit = (task: CourseTask) =>
    !q ||
    [task.code, task.title, task.lesson_title, task.component_title].some(value => (value ?? '').toLowerCase().includes(q));
  const list = show === 'none' ? [] : tasks.filter(task => hit(task) && (show === 'all' || (show === 'fix') === (task.issues?.length ?? 0) > 0));
  const bare = sortedLessons.filter(lesson => !tasks.some(task => task.lesson_uuid === lesson.uuid));

  const table = (rows: CourseTask[]) => (
    <div className='overflow-x-auto'>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Task</TableHead>
            <TableHead>Assesses</TableHead>
            <TableHead>Component</TableHead>
            <TableHead className='text-right'>Course %</TableHead>
            <TableHead>Deadline</TableHead>
            <TableHead>Instrument</TableHead>
            <TableHead className='text-right'>Evidence links</TableHead>
            <TableHead>Where</TableHead>
            <TableHead>Status</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(task => (
            <TableRow key={task.line_item_uuid}>
              <TableCell>
                <span className='font-medium'>{taskLabel(task)}</span>
                <span className='ml-1 inline-flex gap-1'>
                  {task.final_assessment && <Badge variant='secondary'>Final</Badge>}
                  {task.mandatory_pass && <Badge variant='outline'>Mandatory</Badge>}
                  {task.formative && <Badge variant='outline'>Formative</Badge>}
                </span>
              </TableCell>
              <TableCell className='text-xs'>
                <span className='font-mono'>{(task.outcome_codes ?? []).join(', ') || '–'}</span>
                <br />
                <span className='text-muted-foreground font-mono'>{(task.competency_codes ?? []).join(', ') || 'no competency yet'}</span>
              </TableCell>
              <TableCell>{task.component_title ?? '–'}</TableCell>
              <TableCell className='text-right'>{task.formative ? 'Formative' : pct(task.course_contribution_percentage)}</TableCell>
              <TableCell>{task.due_at ? dateOnly(task.due_at) : <span className='text-muted-foreground'>Not set</span>}</TableCell>
              <TableCell className='text-xs'>{task.instrument}</TableCell>
              <TableCell className='text-right'>{task.evidence_links ?? 0}</TableCell>
              <TableCell className='text-xs'>{task.delivery_context === 'class' ? 'In class' : 'Independent'}</TableCell>
              <TableCell>
                {task.issues?.length ? (
                  <Badge variant='destructive'>
                    {task.issues.length} {task.issues.length === 1 ? 'fix' : 'fixes'}
                  </Badge>
                ) : (
                  <Badge variant='default'>Valid</Badge>
                )}
              </TableCell>
              <TableCell>
                <Button type='button' variant='outline' size='sm' onClick={() => setOpenTask({ uuid: task.line_item_uuid ?? '', tab: 'details' })}>
                  Open
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );

  let groups: { key: string; title: string; sub?: string; rows: CourseTask[]; lessonUuid?: string }[];
  if (groupBy === 'lesson') {
    groups = sortedLessons
      .filter(lesson => (show === 'none' ? bare.includes(lesson) : show === 'all' ? !q || list.some(task => task.lesson_uuid === lesson.uuid) || (lesson.title ?? '').toLowerCase().includes(q) : list.some(task => task.lesson_uuid === lesson.uuid)))
      .map(lesson => {
        const all = tasks.filter(task => task.lesson_uuid === lesson.uuid);
        return {
          key: lesson.uuid,
          title: `${lesson.lesson_number ?? ''}. ${lesson.title ?? 'Untitled lesson'}`.replace(/^\. /, ''),
          sub: all.length ? `${all.length} ${all.length === 1 ? 'task' : 'tasks'}` : undefined,
          rows: list.filter(task => task.lesson_uuid === lesson.uuid),
          lessonUuid: lesson.uuid,
        };
      });
    const lost = list.filter(task => !sortedLessons.some(lesson => lesson.uuid === task.lesson_uuid));
    if (lost.length) groups.push({ key: 'no-lesson', title: 'No lesson', sub: 'The lesson of these tasks was removed. Open each task to choose another.', rows: lost });
  } else {
    groups = components
      .map(component => ({
        key: component.uuid,
        title: `${component.title} · ${component.weight_percentage ?? 0}%`,
        rows: list.filter(task => task.component_uuid === component.uuid),
      }))
      .filter(group => group.rows.length > 0);
  }

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex flex-wrap items-center gap-2'>
          <Input type='search' placeholder='Search tasks' aria-label='Search tasks' className='w-44' value={search} onChange={event => setSearch(event.target.value)} />
          <Select value={groupBy} onValueChange={value => setGroupBy(value === 'component' ? 'component' : 'lesson')}>
            <SelectTrigger className='w-44' aria-label='Group tasks by'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value='lesson'>Group by lesson</SelectItem>
              <SelectItem value='component'>Group by component</SelectItem>
            </SelectContent>
          </Select>
          <Select value={show} onValueChange={value => setShow(value as typeof show)}>
            <SelectTrigger className='w-40' aria-label='Show tasks'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value='all'>All tasks</SelectItem>
              <SelectItem value='fix'>Needs fixing</SelectItem>
              <SelectItem value='ok'>Valid</SelectItem>
              <SelectItem value='none'>Without tasks</SelectItem>
            </SelectContent>
          </Select>
          <span className='text-muted-foreground text-sm'>
            {list.length} {list.length === 1 ? 'task' : 'tasks'} · {sortedLessons.length} {sortedLessons.length === 1 ? 'lesson' : 'lessons'}
          </span>
        </div>
        <Button type='button' disabled={disabled || sortedLessons.length === 0 || components.length === 0} onClick={() => setAdding(null)}>
          <Plus className='h-4 w-4' /> Add task
        </Button>
      </div>
      {components.length === 0 && (
        <p className='bg-warning/10 border-warning/40 rounded-md border px-3 py-2 text-sm'>
          Add a graded component in the Assessment structure step first; every task counts under one.
        </p>
      )}
      {bare.length > 0 && show !== 'none' && (
        <p className='bg-warning/10 border-warning/40 rounded-md border px-3 py-2 text-sm'>
          <b>
            {bare.length} {bare.length === 1 ? 'lesson has' : 'lessons have'} no assessment task:
          </b>{' '}
          {bare.map(lesson => lesson.title ?? 'Untitled lesson').join(', ')}.{' '}
          <button type='button' className='underline' onClick={() => { setShow('none'); setGroupBy('lesson'); setSearch(''); }}>
            Show only these
          </button>
        </p>
      )}
      {tasksQuery.isLoading ? (
        <Skeleton className='h-40 w-full' />
      ) : tasksQuery.isError ? (
        <p className='text-destructive text-sm'>{getErrorMessage(tasksQuery.error, 'Could not load the tasks.')}</p>
      ) : groups.length === 0 ? (
        <p className='text-muted-foreground rounded-md border px-3 py-6 text-center text-sm'>
          {show === 'none' ? 'Every lesson is covered.' : 'No tasks match. Change the search or filters.'}
        </p>
      ) : (
        groups.map(group => (
          <section key={group.key} className='space-y-2 rounded-md border p-3'>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <div>
                <h3 className='text-sm font-semibold'>{group.title}</h3>
                {group.sub && <p className='text-muted-foreground text-xs'>{group.sub}</p>}
              </div>
              {group.lessonUuid && (
                <Button type='button' variant='outline' size='sm' disabled={disabled || components.length === 0} onClick={() => setAdding(group.lessonUuid ?? null)}>
                  <Plus className='h-3.5 w-3.5' /> Add task
                </Button>
              )}
            </div>
            {group.rows.length > 0 ? (
              table(group.rows)
            ) : (
              <p className='text-sm'>
                <Badge variant='outline'>No assessment task</Badge>{' '}
                <span className='text-muted-foreground'>Add a task, or mark the lesson as not assessed in its lesson plan.</span>
              </p>
            )}
          </section>
        ))
      )}
      {adding !== false && (
        <AddTaskDialog
          courseUuid={courseUuid}
          lessons={sortedLessons}
          components={components}
          lessonUuid={adding}
          onClose={() => setAdding(false)}
          onCreated={task => {
            setAdding(false);
            setOpenTask({ uuid: task.line_item_uuid ?? '', tab: 'rubric' });
          }}
        />
      )}
    </div>
  );
}

function AddTaskDialog({
  courseUuid,
  lessons,
  components,
  lessonUuid,
  onClose,
  onCreated,
}: {
  courseUuid: string;
  lessons: TaskLesson[];
  components: (CourseAssessment & { uuid: string })[];
  lessonUuid: string | null;
  onClose: () => void;
  onCreated: (task: CourseTask) => void;
}) {
  const client = useQueryClient();
  const create = useMutation(createCourseTaskMutation());
  const [title, setTitle] = useState('');
  const [lesson, setLesson] = useState(lessonUuid ?? lessons[0]?.uuid ?? '');
  const [component, setComponent] = useState(components[0]?.uuid ?? '');
  const [submission, setSubmission] = useState<Submission>('file');
  const [instructions, setInstructions] = useState('');
  const problem = title.trim() === '' ? 'Give the task a title.' : !lesson ? 'Choose a lesson.' : !component ? 'Choose a component.' : null;

  const submit = async () => {
    if (problem) return;
    try {
      const response = await create.mutateAsync({
        path: { courseUuid },
        body: { title: title.trim(), lesson_uuid: lesson, course_assessment_uuid: component, submission_type: submission, instructions: instructions || undefined },
      });
      if (response.error || response.success === false || !response.data) throw new Error(getErrorMessage(response, 'Could not add the task.'));
      toast.success('Task added. Now choose its criteria.');
      await invalidateTasks(client, courseUuid, [component]);
      onCreated(response.data);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not add the task.'));
    }
  };

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='max-h-[85vh] overflow-y-auto sm:max-w-2xl'>
        <DialogHeader>
          <DialogTitle>Add an assessment task</DialogTitle>
          <DialogDescription>Next you choose the criteria. Competencies, outcomes and component are matched for you.</DialogDescription>
        </DialogHeader>
        <div className='grid gap-3 sm:grid-cols-2'>
          <div className='space-y-1.5 sm:col-span-2'>
            <Label htmlFor='task-title'>Task title</Label>
            <Input id='task-title' value={title} onChange={event => setTitle(event.target.value)} />
          </div>
          <div className='space-y-1.5'>
            <Label>Lesson</Label>
            <Select value={lesson} onValueChange={setLesson}>
              <SelectTrigger aria-label='Lesson'>
                <SelectValue placeholder='Choose a lesson' />
              </SelectTrigger>
              <SelectContent>
                {lessons.map(item => (
                  <SelectItem key={item.uuid} value={item.uuid}>
                    {item.lesson_number != null ? `${item.lesson_number}. ` : ''}
                    {item.title ?? 'Untitled lesson'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className='space-y-1.5'>
            <Label>Component</Label>
            <Select value={component} onValueChange={setComponent}>
              <SelectTrigger aria-label='Component'>
                <SelectValue placeholder='Choose a component' />
              </SelectTrigger>
              <SelectContent>
                {components.map(item => (
                  <SelectItem key={item.uuid} value={item.uuid}>
                    {item.title} · {item.weight_percentage ?? 0}%
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className='space-y-1.5 sm:col-span-2'>
            <Label>Method and submission</Label>
            <Select value={submission} onValueChange={value => setSubmission(value as Submission)}>
              <SelectTrigger aria-label='Submission type'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='file'>Rubric · Document or file</SelectItem>
                <SelectItem value='audio'>Rubric · Audio recording</SelectItem>
                <SelectItem value='video'>Rubric · Video recording</SelectItem>
                <SelectItem value='observation'>Rubric · Observed by instructor</SelectItem>
                <SelectItem value='quiz'>Quiz · Online quiz, for knowledge</SelectItem>
              </SelectContent>
            </Select>
            <p className='text-muted-foreground text-xs'>A submitted task gets an assignment the learner uploads to; an observed one is marked in class.</p>
          </div>
          <div className='space-y-1.5 sm:col-span-2'>
            <Label>Instructions for the learner</Label>
            <SimpleEditor value={instructions} onChange={setInstructions} />
          </div>
        </div>
        <DialogFooter>
          {problem && <p className='text-destructive mr-auto text-xs'>{problem}</p>}
          <Button type='button' variant='outline' onClick={onClose}>
            Cancel
          </Button>
          <Button type='button' disabled={create.isPending || Boolean(problem)} onClick={() => void submit()}>
            {create.isPending ? <Spinner /> : null}
            Add and choose criteria
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type DetailDraft = {
  title: string;
  lesson: string;
  component: string;
  submission: Submission;
  instructions: string;
  due: string;
  minutes: string;
  resources: string;
  delivery: 'independent' | 'class';
  passMark: string;
  formative: boolean;
  required: boolean;
  mandatory: boolean;
  final: boolean;
  reassess: boolean;
  academicOnly: boolean;
  academicReason: string;
  cumulative: boolean;
  cumulativeReason: string;
  cumulativeOutcomes: string[];
};

const toDraft = (task: CourseTask): DetailDraft => ({
  title: task.title ?? '',
  lesson: task.lesson_uuid ?? '',
  component: task.component_uuid ?? '',
  submission: (task.submission_type ?? 'file') as Submission,
  instructions: task.instructions ?? '',
  due: dateOnly(task.due_at),
  minutes: task.expected_minutes != null ? String(task.expected_minutes) : '',
  resources: task.resources ?? '',
  delivery: task.delivery_context === 'class' ? 'class' : 'independent',
  passMark: task.pass_mark_percentage != null ? String(task.pass_mark_percentage) : '',
  formative: Boolean(task.formative),
  required: task.required !== false,
  mandatory: Boolean(task.mandatory_pass),
  final: Boolean(task.final_assessment),
  reassess: task.allow_reassessment !== false,
  academicOnly: Boolean(task.academic_only),
  academicReason: task.academic_only_reason ?? '',
  cumulative: Boolean(task.cumulative),
  cumulativeReason: task.cumulative_reason ?? '',
  cumulativeOutcomes: task.cumulative_outcome_uuids ?? [],
});

/** One task: Details (what the learner does, where it happens, how it counts), Rubric or quiz, Evidence, Learner preview. */
function TaskDetail({
  courseUuid,
  taskUuid,
  initialTab,
  lessons,
  disabled,
  onBack,
}: {
  courseUuid: string;
  taskUuid: string;
  initialTab: string;
  lessons: TaskLesson[];
  disabled?: boolean;
  onBack: () => void;
}) {
  const client = useQueryClient();
  const tasksQuery = useCourseTasks(courseUuid);
  const task = useMemo(() => ((tasksQuery.data?.data ?? []) as CourseTask[]).find(entry => entry.line_item_uuid === taskUuid), [tasksQuery.data, taskUuid]);
  const { components } = useGradableComponents(courseUuid);
  const lineItems = useQuery({
    ...getLineItemsOptions({ path: { courseUuid, assessmentUuid: task?.component_uuid ?? '' } }),
    enabled: Boolean(task?.component_uuid),
    staleTime: STALE_TIMES.entity,
  });
  const item = useMemo(() => (lineItems.data?.data ?? []).find(entry => entry.uuid === taskUuid), [lineItems.data, taskUuid]);
  const outcomesQuery = useQuery({
    ...getCourseLearningOutcomesOptions({ path: { uuid: courseUuid } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
  });
  const [tab, setTab] = useState(initialTab);
  const [draft, setDraft] = useState<DetailDraft | null>(null);
  useEffect(() => {
    if (task) setDraft(toDraft(task));
  }, [task]);
  const update = useMutation(updateCourseTaskMutation());
  const remove = useMutation(deleteCourseTaskMutation());
  const [confirmingRemove, setConfirmingRemove] = useState(false);

  if (tasksQuery.isLoading || !task || !draft) {
    return tasksQuery.isLoading ? (
      <Skeleton className='h-48 w-full' />
    ) : (
      <div className='space-y-3'>
        <Button type='button' variant='link' className='px-0' onClick={onBack}>
          <ArrowLeft className='h-4 w-4' /> All tasks
        </Button>
        <p className='text-muted-foreground text-sm'>This task no longer exists.</p>
      </div>
    );
  }

  const patch = (change: Partial<DetailDraft>) => setDraft(current => (current ? { ...current, ...change } : current));
  const component = components.find(entry => entry.uuid === draft.component);
  const minutesOk = draft.minutes.trim() === '' || (Number(draft.minutes) >= 1 && Number(draft.minutes) <= 1440);
  const passMarkOk = draft.passMark.trim() === '' || (Number(draft.passMark) >= 0 && Number(draft.passMark) <= 100);
  const problem =
    draft.title.trim() === ''
      ? 'Give the task a title.'
      : !draft.component
        ? 'Choose a component.'
        : draft.formative && draft.mandatory
          ? 'A formative task is practice only; it cannot be a must-pass task.'
          : draft.mandatory && !draft.required
            ? 'A must-pass task is required to complete the course; it cannot be optional.'
            : draft.academicOnly && draft.academicReason.trim() === ''
              ? 'Say why this task gives no competency evidence.'
              : draft.cumulative && (draft.cumulativeReason.trim() === '' || draft.cumulativeOutcomes.length === 0)
                ? 'A cumulative task needs a reason and the earlier outcomes it assesses.'
                : !minutesOk
                  ? 'Expected minutes must be between 1 and 1440.'
                  : !passMarkOk
                    ? 'The task pass mark must be between 0 and 100.'
                    : null;

  const saveDetails = async () => {
    if (problem) return;
    try {
      const response = await update.mutateAsync({
        path: { courseUuid, lineItemUuid: taskUuid },
        body: {
          title: draft.title.trim(),
          lesson_uuid: draft.lesson || undefined,
          course_assessment_uuid: draft.component,
          submission_type: draft.submission,
          instructions: draft.instructions,
          resources: draft.resources,
          // The API takes an ISO date-time; the generated type says Date but the wire format is the string.
          due_at: draft.due ? (`${draft.due}T23:59:00` as unknown as Date) : undefined,
          expected_minutes: draft.minutes.trim() === '' ? undefined : Number(draft.minutes),
          delivery_context: draft.delivery,
          pass_mark_percentage: draft.passMark.trim() === '' ? undefined : Number(draft.passMark),
          mandatory_pass: draft.mandatory,
          formative: draft.formative,
          required: draft.required,
          final_assessment: draft.final,
          allow_reassessment: draft.reassess,
          academic_only: draft.academicOnly,
          academic_only_reason: draft.academicOnly ? draft.academicReason.trim() : undefined,
          cumulative: draft.cumulative,
          cumulative_reason: draft.cumulative ? draft.cumulativeReason.trim() : undefined,
          cumulative_outcome_uuids: draft.cumulative ? draft.cumulativeOutcomes : [],
        },
      });
      if (response.error || response.success === false) throw new Error(getErrorMessage(response, 'Could not save the task.'));
      toast.success('Task saved.');
      await invalidateTasks(client, courseUuid, [task.component_uuid ?? '', draft.component].filter(Boolean));
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not save the task.'));
    }
  };

  const removeTask = async () => {
    try {
      const response = await remove.mutateAsync({ path: { courseUuid, lineItemUuid: taskUuid } });
      if (response && typeof response === 'object' && 'success' in response && response.success === false) {
        throw new Error(getErrorMessage(response, 'Could not remove the task.'));
      }
      toast.success('Task removed.');
      await invalidateTasks(client, courseUuid, [task.component_uuid ?? '']);
      onBack();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not remove the task.'));
    }
  };

  const outcomes = outcomesQuery.data?.data?.outcomes ?? [];
  const share =
    component && task.course_contribution_percentage != null && component.weight_percentage
      ? Math.round((task.course_contribution_percentage / component.weight_percentage) * 10000) / 100
      : null;

  return (
    <div className='space-y-4'>
      <Button type='button' variant='link' className='px-0' onClick={onBack}>
        <ArrowLeft className='h-4 w-4' /> All tasks
      </Button>
      <div className='flex flex-wrap items-start justify-between gap-3'>
        <div>
          <h2 className='text-lg font-semibold'>{taskLabel(task)}</h2>
          <p className='text-muted-foreground text-sm'>
            {task.lesson_title ?? 'No lesson'} · {task.component_title ?? 'No component'} · {task.formative ? 'formative' : `${pct(task.course_contribution_percentage)} of the course`}
          </p>
        </div>
        <div className='flex items-center gap-2'>
          {task.issues?.length ? (
            <Badge variant='destructive'>
              {task.issues.length} {task.issues.length === 1 ? 'thing' : 'things'} to fix
            </Badge>
          ) : (
            <Badge>Valid</Badge>
          )}
          {confirmingRemove ? (
            <>
              <span className='text-muted-foreground text-xs'>Grades and evidence go with it.</span>
              <Button type='button' variant='destructive' size='sm' disabled={disabled || remove.isPending} onClick={() => void removeTask()}>
                {remove.isPending ? <Spinner /> : null}
                Remove task
              </Button>
              <Button type='button' variant='outline' size='sm' onClick={() => setConfirmingRemove(false)}>
                Keep
              </Button>
            </>
          ) : (
            <Button type='button' variant='outline' size='sm' disabled={disabled} onClick={() => setConfirmingRemove(true)}>
              <Trash2 className='h-3.5 w-3.5' /> Remove
            </Button>
          )}
        </div>
      </div>
      {task.issues?.length ? (
        <ul className='bg-destructive/10 border-destructive/40 text-destructive list-disc rounded-md border px-3 py-2 pl-7 text-sm'>
          {task.issues.map(issue => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      ) : null}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value='details'>Details</TabsTrigger>
          <TabsTrigger value='rubric'>{task.kind === 'quiz' ? 'Quiz' : 'Rubric'}</TabsTrigger>
          <TabsTrigger value='evidence'>Evidence</TabsTrigger>
          <TabsTrigger value='preview'>Learner preview</TabsTrigger>
        </TabsList>

        <TabsContent value='details' className='space-y-6 pt-4'>
          <section className='space-y-3'>
            <h3 className='text-sm font-semibold'>What the learner does</h3>
            <div className='grid gap-3 sm:grid-cols-2'>
              <div className='space-y-1.5'>
                <Label htmlFor='td-title'>Task title</Label>
                <Input id='td-title' value={draft.title} onChange={event => patch({ title: event.target.value })} />
              </div>
              <div className='space-y-1.5'>
                <Label>Lesson</Label>
                <Select value={draft.lesson} onValueChange={value => patch({ lesson: value })}>
                  <SelectTrigger aria-label='Lesson'>
                    <SelectValue placeholder='Choose a lesson' />
                  </SelectTrigger>
                  <SelectContent>
                    {lessons.map(lesson => (
                      <SelectItem key={lesson.uuid} value={lesson.uuid}>
                        {lesson.lesson_number != null ? `${lesson.lesson_number}. ` : ''}
                        {lesson.title ?? 'Untitled lesson'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className='space-y-1.5 sm:col-span-2'>
                <Label>Instructions for the learner</Label>
                <SimpleEditor value={draft.instructions} onChange={value => patch({ instructions: value })} />
              </div>
              <div className='space-y-1.5'>
                <Label>Submission type</Label>
                <Select value={draft.submission} onValueChange={value => patch({ submission: value as Submission })}>
                  <SelectTrigger aria-label='Submission type'>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(task.kind === 'quiz' ? ['quiz'] : ['file', 'audio', 'video', 'observation']).map(value => (
                      <SelectItem key={value} value={value}>
                        {SUBMISSION_LABEL[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className='space-y-1.5'>
                <Label htmlFor='td-due'>Deadline</Label>
                <Input id='td-due' type='date' value={draft.due} onChange={event => patch({ due: event.target.value })} />
                <p className='text-muted-foreground text-xs'>The course deadline. An instructor can set a different one for their class. Late work loses the policy&apos;s points.</p>
              </div>
              <div className='space-y-1.5'>
                <Label htmlFor='td-minutes'>Expected minutes</Label>
                <Input id='td-minutes' type='number' min={1} max={1440} value={draft.minutes} onChange={event => patch({ minutes: event.target.value })} />
              </div>
              <div className='space-y-1.5'>
                <Label htmlFor='td-resources'>Resources</Label>
                <Input id='td-resources' value={draft.resources} onChange={event => patch({ resources: event.target.value })} />
              </div>
            </div>
          </section>

          <section className='space-y-3'>
            <h3 className='text-sm font-semibold'>Where it happens</h3>
            <Select value={draft.delivery} onValueChange={value => patch({ delivery: value === 'class' ? 'class' : 'independent' })}>
              <SelectTrigger className='w-full max-w-lg' aria-label='Delivery'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='independent'>Independent: the learner submits in their own time</SelectItem>
                <SelectItem value='class'>Class-bound: happens in a planned session</SelectItem>
              </SelectContent>
            </Select>
          </section>

          <section className='space-y-3'>
            <h3 className='text-sm font-semibold'>How it counts</h3>
            <div className='grid gap-3 sm:grid-cols-2'>
              <div className='space-y-1.5'>
                <Label>Component</Label>
                <Select value={draft.component} onValueChange={value => patch({ component: value })}>
                  <SelectTrigger aria-label='Component'>
                    <SelectValue placeholder='Choose a component' />
                  </SelectTrigger>
                  <SelectContent>
                    {components.map(entry => (
                      <SelectItem key={entry.uuid} value={entry.uuid}>
                        {entry.title} · {entry.weight_percentage ?? 0}%
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className='space-y-1.5'>
                <Label htmlFor='td-pass'>Task pass mark (%)</Label>
                <Input id='td-pass' type='number' min={0} max={100} placeholder='Course pass mark' value={draft.passMark} onChange={event => patch({ passMark: event.target.value })} />
              </div>
            </div>
            <div className='grid gap-x-6 gap-y-2 sm:grid-cols-2'>
              {(
                [
                  ['formative', 'Formative: practice only, no course weight'],
                  ['required', 'Required to complete the course'],
                  ['mandatory', 'Mandatory pass: failing it holds the course even with a high score'],
                  ['final', 'Counts as final assessment evidence'],
                  ['reassess', 'Learner may retake it'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className='flex items-center gap-2 text-sm'>
                  <Checkbox checked={draft[key]} aria-label={label} onCheckedChange={checked => patch({ [key]: checked === true } as Partial<DetailDraft>)} />
                  {label}
                </label>
              ))}
            </div>
            <p className='text-sm'>
              Course contribution: <b>{task.formative || draft.formative ? '0%' : pct(task.course_contribution_percentage)}</b>
              {component && share != null && !draft.formative ? ` (${component.title} ${component.weight_percentage}% × ${share}%)` : ''}. Weights are set in the Assessment structure step.
            </p>
            <details className='rounded-md border px-3 py-2 text-sm'>
              <summary className='cursor-pointer'>Academic-only and cumulative tasks</summary>
              <div className='mt-2 space-y-2'>
                <label className='flex items-center gap-2 text-sm'>
                  <Checkbox checked={draft.academicOnly} aria-label='Academic only' onCheckedChange={checked => patch({ academicOnly: checked === true })} />
                  Academic only: gives no competency evidence
                </label>
                {draft.academicOnly && <Input placeholder='Reason' aria-label='Why the task is academic only' value={draft.academicReason} onChange={event => patch({ academicReason: event.target.value })} />}
                <label className='flex items-center gap-2 text-sm'>
                  <Checkbox checked={draft.cumulative} aria-label='Cumulative' onCheckedChange={checked => patch({ cumulative: checked === true })} />
                  Cumulative: also assesses earlier lessons
                </label>
                {draft.cumulative && (
                  <div className='space-y-2'>
                    <Input placeholder='Reason' aria-label='Why the task is cumulative' value={draft.cumulativeReason} onChange={event => patch({ cumulativeReason: event.target.value })} />
                    <fieldset className='space-y-1'>
                      <legend className='text-muted-foreground text-xs'>Earlier outcomes assessed</legend>
                      {outcomes.flatMap(outcome =>
                        outcome.uuid
                          ? [
                              <label key={outcome.uuid} className='flex items-center gap-2 text-xs'>
                                <Checkbox
                                  checked={draft.cumulativeOutcomes.includes(outcome.uuid)}
                                  aria-label={`Assesses ${outcome.code ?? 'outcome'}`}
                                  onCheckedChange={checked =>
                                    patch({
                                      cumulativeOutcomes:
                                        checked === true
                                          ? [...new Set([...draft.cumulativeOutcomes, outcome.uuid as string])]
                                          : draft.cumulativeOutcomes.filter(uuid => uuid !== outcome.uuid),
                                    })
                                  }
                                />
                                <span className='font-mono'>{outcome.code}</span>
                                <span className='text-muted-foreground'>{outcome.description}</span>
                              </label>,
                            ]
                          : []
                      )}
                    </fieldset>
                  </div>
                )}
              </div>
            </details>
          </section>
          <div className='flex flex-wrap items-center justify-end gap-2'>
            {problem && <p className='text-destructive text-xs'>{problem}</p>}
            <Button type='button' disabled={disabled || update.isPending || Boolean(problem)} onClick={() => void saveDetails()}>
              {update.isPending ? <Spinner /> : null}
              Save details
            </Button>
          </div>
        </TabsContent>

        <TabsContent value='rubric' className='pt-4'>
          {lineItems.isLoading || !item ? (
            <Skeleton className='h-32 w-full' />
          ) : (
            <CourseTaskInstrumentForm key={`${item.uuid}-${lineItems.dataUpdatedAt}`} courseUuid={courseUuid} task={task} item={item} section='rubric' disabled={disabled} />
          )}
        </TabsContent>
        <TabsContent value='evidence' className='pt-4'>
          {lineItems.isLoading || !item ? (
            <Skeleton className='h-32 w-full' />
          ) : (
            <CourseTaskInstrumentForm key={`${item.uuid}-${lineItems.dataUpdatedAt}-e`} courseUuid={courseUuid} task={task} item={item} section='evidence' disabled={disabled} />
          )}
        </TabsContent>
        <TabsContent value='preview' className='pt-4'>
          <div className='space-y-3 rounded-md border p-4'>
            <h3 className='text-lg font-semibold'>{task.title}</h3>
            <p className='text-muted-foreground text-sm'>
              {SUBMISSION_LABEL[task.submission_type ?? 'file']}
              {task.expected_minutes ? ` · ${task.expected_minutes} minutes` : ''}
              {task.due_at ? ` · due ${dateOnly(task.due_at)}` : ' · no deadline'}
            </p>
            {task.instructions ? (
              <div className='prose prose-sm max-w-none' dangerouslySetInnerHTML={{ __html: task.instructions }} />
            ) : (
              <p className='text-muted-foreground text-sm'>No instructions yet.</p>
            )}
            {task.resources && (
              <p className='text-sm'>
                <b>Resources:</b> {task.resources}
              </p>
            )}
            <p className='text-muted-foreground text-xs'>Marked with: {task.instrument}</p>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
