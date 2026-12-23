'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, CircleAlert, Info, Play } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import Spinner from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getErrorMessage } from '@/lib/error-utils';
import { STALE_TIMES } from '@/lib/query-client';
import {
  getCourseAssessmentPreviewOptions,
  simulateCourseAssessmentMutation,
} from '@/services/client/@tanstack/react-query.gen';
import type {
  CourseAssessmentPreview as ApiPreview,
  CourseAssessmentSimulation as ApiSimulation,
} from '@/services/client/types.gen';

// The generated types mark every field optional; the panel works on filled-in views.
type Task = {
  line_item_uuid: string;
  title: string;
  lesson_number: number | null;
  weight_percentage: number | null;
  max_score: number | null;
  rubrics: number;
  criteria: number;
  evidence: number;
  mandatory_pass: boolean;
  pass_mark_percentage: number | null;
  formative: boolean;
  required: boolean;
  final_assessment: boolean;
  academic_only: boolean;
  course_contribution_percentage: number | null;
};
type Component = {
  uuid: string;
  title: string;
  weight_percentage: number | null;
  aggregation_strategy: string | null;
  is_required: boolean;
  attendance: boolean;
  must_pass: boolean;
  pass_mark_percentage: number | null;
  tasks: Task[];
  task_weight_total: number | null;
};
type CompetencyTask = { line_item_uuid: string; title: string; evidence_rows: number; final: boolean };
type Competency = {
  uuid: string;
  code: string;
  name: string;
  outcome_codes: string[];
  attainment_threshold_percentage: number | null;
  minimum_qualifying_tasks: number;
  evidence_aggregation: string | null;
  required_for_completion: boolean;
  final_evidence_required: boolean;
  tasks: CompetencyTask[];
  final_evidence_mapped: boolean;
  coverage_ok: boolean;
};
type Issue = { severity: string; code: string; message: string; subject_type: string; subject_uuid: string | null; step: string };
type Step = { key: string; state: string; errors: number; warnings: number; notes: number };
type Preview = {
  components: Component[];
  component_weight_total: number | null;
  competencies: Competency[];
  issues: Issue[];
  steps: Step[];
  valid_steps: number;
  total_steps: number;
  ready: boolean;
};
type SimTask = { line_item_uuid: string; title: string; percentage: number | null; counted_percentage: number | null; below_pass_mark: boolean };
type SimComponent = { uuid: string; title: string; weight_percentage: number | null; percentage: number | null; tasks: SimTask[] };
type SimCompetency = { competency_uuid: string; competency_name: string; score_percentage: number | null; attainment_threshold_percentage: number | null; status: string };
type Simulation = {
  components: SimComponent[];
  final_grade: number | null;
  pass_mark_percentage: number | null;
  result: string;
  reasons: string[];
  competencies: SimCompetency[];
};

function normalizePreview(api: ApiPreview): Preview {
  return {
    components: (api.components ?? []).map(component => ({
      uuid: component.uuid ?? '',
      title: component.title ?? 'Component',
      weight_percentage: component.weight_percentage ?? null,
      aggregation_strategy: component.aggregation_strategy ?? null,
      is_required: Boolean(component.is_required),
      attendance: Boolean(component.attendance),
      must_pass: Boolean(component.must_pass),
      pass_mark_percentage: component.pass_mark_percentage ?? null,
      task_weight_total: component.task_weight_total ?? null,
      tasks: (component.tasks ?? []).map(task => ({
        line_item_uuid: task.line_item_uuid ?? '',
        title: task.title ?? 'Task',
        lesson_number: task.lesson_number ?? null,
        weight_percentage: task.weight_percentage ?? null,
        max_score: task.max_score ?? null,
        rubrics: task.rubrics ?? 0,
        criteria: task.criteria ?? 0,
        evidence: task.evidence ?? 0,
        mandatory_pass: Boolean(task.mandatory_pass),
        pass_mark_percentage: task.pass_mark_percentage ?? null,
        formative: Boolean(task.formative),
        required: task.required !== false,
        final_assessment: Boolean(task.final_assessment),
        academic_only: Boolean(task.academic_only),
        course_contribution_percentage: task.course_contribution_percentage ?? null,
      })),
    })),
    component_weight_total: api.component_weight_total ?? null,
    competencies: (api.competencies ?? []).map(competency => ({
      uuid: competency.uuid ?? '',
      code: competency.code ?? '',
      name: competency.name ?? 'Competency',
      outcome_codes: competency.outcome_codes ?? [],
      attainment_threshold_percentage: competency.attainment_threshold_percentage ?? null,
      minimum_qualifying_tasks: competency.minimum_qualifying_tasks ?? 1,
      evidence_aggregation: competency.evidence_aggregation ?? null,
      required_for_completion: Boolean(competency.required_for_completion),
      final_evidence_required: Boolean(competency.final_evidence_required),
      final_evidence_mapped: Boolean(competency.final_evidence_mapped),
      coverage_ok: Boolean(competency.coverage_ok),
      tasks: (competency.tasks ?? []).map(task => ({
        line_item_uuid: task.line_item_uuid ?? '',
        title: task.title ?? 'Task',
        evidence_rows: task.evidence_rows ?? 0,
        final: Boolean(task.final),
      })),
    })),
    issues: (api.issues ?? []).map(issue => ({
      severity: issue.severity ?? 'warning',
      code: issue.code ?? '',
      message: issue.message ?? '',
      subject_type: issue.subject_type ?? '',
      subject_uuid: issue.subject_uuid ?? null,
      step: issue.step ?? '',
    })),
    steps: (api.steps ?? []).map(step => ({
      key: step.key ?? '',
      state: step.state ?? 'valid',
      errors: step.errors ?? 0,
      warnings: step.warnings ?? 0,
      notes: step.notes ?? 0,
    })),
    valid_steps: api.valid_steps ?? 0,
    total_steps: api.total_steps ?? 0,
    ready: Boolean(api.ready),
  };
}

function normalizeSimulation(api: ApiSimulation): Simulation {
  return {
    components: (api.components ?? []).map(component => ({
      uuid: component.uuid ?? '',
      title: component.title ?? 'Component',
      weight_percentage: component.weight_percentage ?? null,
      percentage: component.percentage ?? null,
      tasks: (component.tasks ?? []).map(task => ({
        line_item_uuid: task.line_item_uuid ?? '',
        title: task.title ?? 'Task',
        percentage: task.percentage ?? null,
        counted_percentage: task.counted_percentage ?? null,
        below_pass_mark: Boolean(task.below_pass_mark),
      })),
    })),
    final_grade: api.final_grade ?? null,
    pass_mark_percentage: api.pass_mark_percentage ?? null,
    result: api.result ?? 'IN_PROGRESS',
    reasons: api.reasons ?? [],
    competencies: (api.competencies ?? []).map(competency => ({
      competency_uuid: competency.competency_uuid ?? '',
      competency_name: competency.competency_name ?? 'Competency',
      score_percentage: competency.score_percentage ?? null,
      attainment_threshold_percentage: competency.attainment_threshold_percentage ?? null,
      status: competency.status ?? 'NO_EVIDENCE_MAPPED',
    })),
  };
}

const STATUS_LABEL: Record<string, string> = {
  ATTAINED: 'Attained',
  NOT_ATTAINED: 'Not attained',
  INSUFFICIENT_EVIDENCE: 'Needs more evidence',
  NO_EVIDENCE_MAPPED: 'No evidence mapped',
};

const pct = (value: number | null | undefined) => (value == null ? '–' : `${value}%`);

/**
 * Step 9 of the builder: the assessment configuration read back as one piece with its problems,
 * the competency coverage, and a simulator that runs an imagined learner through the structure,
 * the policy and the competency rules with the gradebook's own arithmetic.
 */
export function CourseAssessmentPreviewPanel({ courseUuid }: { courseUuid: string }) {
  const query = useQuery({
    ...getCourseAssessmentPreviewOptions({ path: { courseUuid } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.live,
  });
  const api = query.data?.data;
  const preview = useMemo(() => (api ? normalizePreview(api) : null), [api]);
  if (!courseUuid) return null;
  if (query.isLoading) return <Skeleton className='h-64 w-full' />;
  if (query.isError || !preview || query.data?.error || query.data?.success === false) {
    return (
      <p className='text-destructive text-sm'>
        {getErrorMessage(query.error ?? query.data, 'Could not load the assessment preview.')}
      </p>
    );
  }
  const errors = preview.issues.filter(issue => issue.severity === 'error');
  const warnings = preview.issues.filter(issue => issue.severity === 'warning');
  const notes = preview.issues.filter(issue => issue.severity === 'note');

  return (
    <div className='space-y-4'>
      <div
        className={`flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 ${
          preview.ready ? 'border-success/40 bg-success/5' : 'border-destructive/40 bg-destructive/5'
        }`}
      >
        {preview.ready ? (
          <CheckCircle2 className='text-success h-5 w-5 shrink-0' />
        ) : (
          <CircleAlert className='text-destructive h-5 w-5 shrink-0' />
        )}
        <div className='min-w-0 flex-1'>
          <p className='text-sm font-semibold'>
            {preview.ready ? 'The assessment is sound' : `${errors.length} problem${errors.length === 1 ? '' : 's'} to fix`}
          </p>
          <p className='text-muted-foreground text-xs'>
            {preview.components.length} component{preview.components.length === 1 ? '' : 's'} weighing{' '}
            {preview.component_weight_total}% · {preview.competencies.length} competenc
            {preview.competencies.length === 1 ? 'y' : 'ies'} · {warnings.length} warning
            {warnings.length === 1 ? '' : 's'}
            {preview.total_steps > 0 ? ` · ${preview.valid_steps} of ${preview.total_steps} steps valid` : ''}
          </p>
        </div>
        <Button type='button' variant='outline' size='sm' onClick={() => void query.refetch()}>
          Re-check
        </Button>
      </div>

      <Tabs defaultValue='validation'>
        <TabsList className='flex-wrap'>
          <TabsTrigger value='validation'>Validation</TabsTrigger>
          <TabsTrigger value='structure'>Structure</TabsTrigger>
          <TabsTrigger value='competencies'>Competency matrix</TabsTrigger>
          <TabsTrigger value='simulation'>Simulation</TabsTrigger>
        </TabsList>

        <TabsContent value='validation' className='space-y-2'>
          {preview.issues.length === 0 ? (
            <p className='text-muted-foreground text-sm'>Nothing to report.</p>
          ) : errors.length + warnings.length === 0 ? (
            <p className='text-muted-foreground text-sm'>All blocking checks passed.</p>
          ) : (
            <ul className='divide-y rounded-md border'>
              {[...errors, ...warnings].map((issue, index) => (
                <li key={`${issue.code}-${issue.subject_uuid ?? index}`} className='flex items-start gap-2 px-3 py-2 text-sm'>
                  {issue.severity === 'error' ? (
                    <CircleAlert className='text-destructive mt-0.5 h-4 w-4 shrink-0' />
                  ) : (
                    <AlertTriangle className='text-warning mt-0.5 h-4 w-4 shrink-0' />
                  )}
                  <span className='min-w-0 flex-1'>{issue.message}</span>
                  <Badge variant='outline' className='shrink-0 text-[10px]'>
                    {issue.step || issue.subject_type}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
          {notes.length > 0 && (
            <div className='space-y-1'>
              <p className='text-muted-foreground text-xs font-medium uppercase tracking-wide'>
                Content notes · suggestions only, they do not block publishing
              </p>
              <ul className='divide-y rounded-md border'>
                {notes.map((issue, index) => (
                  <li key={`${issue.code}-${issue.subject_uuid ?? index}`} className='flex items-start gap-2 px-3 py-2 text-sm'>
                    <Info className='text-muted-foreground mt-0.5 h-4 w-4 shrink-0' />
                    <span className='min-w-0 flex-1'>{issue.message}</span>
                    <Badge variant='outline' className='shrink-0 text-[10px]'>
                      {issue.step || issue.subject_type}
                    </Badge>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </TabsContent>

        <TabsContent value='structure'>
          <StructureTable preview={preview} />
        </TabsContent>

        <TabsContent value='competencies'>
          <CompetencyMatrix preview={preview} />
        </TabsContent>

        <TabsContent value='simulation'>
          <Simulator courseUuid={courseUuid} preview={preview} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function StructureTable({ preview }: { preview: Preview }) {
  return (
    <div className='overflow-x-auto rounded-md border'>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Component / task</TableHead>
            <TableHead className='text-right'>Weight</TableHead>
            <TableHead className='text-right'>Of course</TableHead>
            <TableHead>Marking</TableHead>
            <TableHead>Rules</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {preview.components.map(component => (
            <Fragment key={component.uuid}>
              <TableRow className='bg-muted/40'>
                <TableCell className='font-medium'>
                  {component.title}
                  {component.attendance && <span className='text-muted-foreground'> · attendance</span>}
                  {component.is_required && <span className='text-muted-foreground'> · required</span>}
                </TableCell>
                <TableCell className='text-right font-medium'>{pct(component.weight_percentage)}</TableCell>
                <TableCell className='text-right font-medium'>{pct(component.weight_percentage)}</TableCell>
                <TableCell className='text-muted-foreground text-xs'>
                  {component.aggregation_strategy === 'weighted_average'
                    ? 'weighted average'
                    : component.aggregation_strategy === 'equal'
                      ? 'equal shares'
                      : 'points sum'}
                </TableCell>
                <TableCell className='text-xs'>
                  {component.must_pass && (
                    <span className='mr-2'>
                      must pass{component.pass_mark_percentage != null ? ` ≥${component.pass_mark_percentage}%` : ''}
                    </span>
                  )}
                  {component.task_weight_total != null && (
                    <span className={Math.abs(component.task_weight_total - 100) < 0.005 ? 'text-muted-foreground' : 'text-destructive'}>
                      tasks weigh {component.task_weight_total}%
                    </span>
                  )}
                </TableCell>
              </TableRow>
              {component.tasks.map(task => (
                <TableRow key={task.line_item_uuid}>
                  <TableCell className='pl-8'>
                    {task.title}
                    {task.lesson_number != null && <span className='text-muted-foreground'> · lesson {task.lesson_number}</span>}
                  </TableCell>
                  <TableCell className='text-right'>{task.formative ? <span className='text-muted-foreground'>—</span> : pct(task.weight_percentage)}</TableCell>
                  <TableCell className='text-muted-foreground text-right text-xs'>
                    {task.formative ? '0%' : pct(task.course_contribution_percentage)}
                  </TableCell>
                  <TableCell className='text-muted-foreground text-xs'>
                    {task.rubrics
                      ? `${task.rubrics} rubric${task.rubrics === 1 ? '' : 's'}${task.criteria ? ` · ${task.criteria} criteria` : ''}`
                      : `raw score / ${task.max_score ?? '?'}`}
                    {task.evidence ? ` · ${task.evidence} evidence` : ''}
                  </TableCell>
                  <TableCell className='text-xs'>
                    {[
                      task.formative ? 'formative' : null,
                      !task.required ? 'optional' : null,
                      task.mandatory_pass ? `must pass${task.pass_mark_percentage != null ? ` ≥${task.pass_mark_percentage}%` : ''}` : null,
                      task.final_assessment ? 'final' : null,
                      task.academic_only ? 'academic only' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </TableCell>
                </TableRow>
              ))}
            </Fragment>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function CompetencyMatrix({ preview }: { preview: Preview }) {
  const tasks = useMemo(
    () => preview.components.filter(c => !c.attendance).flatMap(c => c.tasks),
    [preview.components]
  );
  if (preview.competencies.length === 0) {
    return <p className='text-muted-foreground text-sm'>No competencies yet.</p>;
  }
  return (
    <div className='overflow-x-auto rounded-md border'>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Competency</TableHead>
            {tasks.map(task => (
              <TableHead key={task.line_item_uuid} className='text-center text-xs'>
                {task.title.split(' ')[0]}
              </TableHead>
            ))}
            <TableHead>Coverage / rules</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {preview.competencies.map(competency => (
            <TableRow key={competency.uuid}>
              <TableCell>
                <p className='font-medium'>{competency.name}</p>
                <p className='text-muted-foreground max-w-xs truncate text-xs'>
                  {competency.code}
                  {competency.outcome_codes.length ? ` · ${competency.outcome_codes.join(', ')}` : ''}
                </p>
              </TableCell>
              {tasks.map(task => {
                const link = competency.tasks.find(t => t.line_item_uuid === task.line_item_uuid);
                return (
                  <TableCell key={task.line_item_uuid} className='text-center'>
                    {link ? (
                      <Badge variant={link.final ? 'default' : 'secondary'} title={link.final ? 'final evidence' : undefined}>
                        {link.evidence_rows}
                      </Badge>
                    ) : (
                      <span className='text-muted-foreground'>–</span>
                    )}
                  </TableCell>
                );
              })}
              <TableCell className='text-xs'>
                <span className={competency.coverage_ok ? 'text-muted-foreground' : 'text-destructive'}>
                  {competency.tasks.length}/{competency.minimum_qualifying_tasks} tasks
                </span>
                {' · '}≥{competency.attainment_threshold_percentage}% · {competency.evidence_aggregation}
                {competency.required_for_completion ? ' · required' : ''}
                {competency.final_evidence_required ? (competency.final_evidence_mapped ? ' · final ✓' : ' · final missing') : ''}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function Simulator({ courseUuid, preview }: { courseUuid: string; preview: Preview }) {
  const [defaultPct, setDefaultPct] = useState('75');
  const [attendancePct, setAttendancePct] = useState('100');
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [result, setResult] = useState<Simulation | null>(null);
  const simulate = useMutation(simulateCourseAssessmentMutation());
  const tasks = useMemo(
    () => preview.components.filter(c => !c.attendance).flatMap(c => c.tasks),
    [preview.components]
  );
  const valid = (value: string) => value.trim() !== '' && Number(value) >= 0 && Number(value) <= 100;
  const problem = !valid(defaultPct)
    ? 'The default percentage must be between 0 and 100.'
    : !valid(attendancePct)
      ? 'Attendance must be between 0 and 100.'
      : Object.values(overrides).some(value => value.trim() !== '' && !valid(value))
        ? 'Task percentages must be between 0 and 100.'
        : null;

  const run = async () => {
    if (problem) return;
    try {
      const response = await simulate.mutateAsync({
        path: { courseUuid },
        body: {
          default_percentage: Number(defaultPct),
          attendance_percentage: Number(attendancePct),
          task_percentages: Object.fromEntries(
            Object.entries(overrides)
              .filter(([, value]) => value.trim() !== '')
              .map(([uuid, value]) => [uuid, Number(value)])
          ),
        },
      });
      if (response.error || response.success === false || !response.data) {
        throw new Error(getErrorMessage(response, 'Could not run the simulation.'));
      }
      setResult(normalizeSimulation(response.data));
    } catch (error) {
      setResult(null);
      throw error instanceof Error ? error : new Error(getErrorMessage(error, 'Could not run the simulation.'));
    }
  };

  return (
    <div className='grid gap-4 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]'>
      <div className='space-y-3'>
        <div className='grid grid-cols-2 gap-2'>
          <div className='space-y-1'>
            <Label htmlFor='sim-default'>Every task scores (%)</Label>
            <Input id='sim-default' type='number' min={0} max={100} value={defaultPct} onChange={e => setDefaultPct(e.target.value)} />
          </div>
          <div className='space-y-1'>
            <Label htmlFor='sim-attendance'>Attendance (%)</Label>
            <Input id='sim-attendance' type='number' min={0} max={100} value={attendancePct} onChange={e => setAttendancePct(e.target.value)} />
          </div>
        </div>
        <details className='rounded-md border px-3 py-2 text-sm'>
          <summary className='cursor-pointer'>Per-task overrides</summary>
          <ul className='mt-2 space-y-1'>
            {tasks.map(task => (
              <li key={task.line_item_uuid} className='flex items-center gap-2'>
                <span className='min-w-0 flex-1 truncate text-xs'>{task.title}</span>
                <Input
                  type='number'
                  min={0}
                  max={100}
                  className='h-7 w-20'
                  placeholder={defaultPct}
                  aria-label={`${task.title} percentage`}
                  value={overrides[task.line_item_uuid] ?? ''}
                  onChange={e => setOverrides(current => ({ ...current, [task.line_item_uuid]: e.target.value }))}
                />
              </li>
            ))}
          </ul>
        </details>
        {problem && <p className='text-destructive text-xs'>{problem}</p>}
        <Button type='button' disabled={simulate.isPending || Boolean(problem)} onClick={() => void run().catch(() => undefined)}>
          {simulate.isPending ? <Spinner /> : <Play className='h-4 w-4' />}
          Run simulation
        </Button>
        {simulate.isError && <p className='text-destructive text-xs'>{getErrorMessage(simulate.error, 'Could not run the simulation.')}</p>}
      </div>

      <div className='space-y-3'>
        {!result ? (
          <p className='text-muted-foreground text-sm'>Run the simulation to see the grade, the result and each competency.</p>
        ) : (
          <>
            <div className='flex flex-wrap items-center gap-3 rounded-md border px-3 py-2'>
              <span className='text-2xl font-semibold'>{pct(result.final_grade)}</span>
              <Badge variant={result.result === 'PASSED' ? 'default' : result.result === 'FAILED' ? 'destructive' : 'secondary'}>
                {result.result === 'PASSED' ? 'Passes' : result.result === 'FAILED' ? 'Fails' : 'Undecided'}
              </Badge>
              {result.pass_mark_percentage != null && (
                <span className='text-muted-foreground text-xs'>pass mark {result.pass_mark_percentage}%</span>
              )}
            </div>
            <ul className='text-muted-foreground list-disc space-y-0.5 pl-5 text-xs'>
              {result.reasons.map(reason => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
            <div className='overflow-x-auto rounded-md border'>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Component</TableHead>
                    <TableHead className='text-right'>Weight</TableHead>
                    <TableHead className='text-right'>Score</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.components.map(component => (
                    <TableRow key={component.uuid}>
                      <TableCell>
                        {component.title}
                        {component.tasks.some(t => t.below_pass_mark) && (
                          <span className='text-destructive text-xs'> · a must-pass task is below its mark</span>
                        )}
                      </TableCell>
                      <TableCell className='text-right'>{pct(component.weight_percentage)}</TableCell>
                      <TableCell className='text-right'>{pct(component.percentage)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {result.competencies.length > 0 && (
              <ul className='divide-y rounded-md border'>
                {result.competencies.map(competency => (
                  <li key={competency.competency_uuid} className='flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-sm'>
                    <span>{competency.competency_name}</span>
                    <span className='flex items-center gap-2'>
                      {competency.score_percentage != null && (
                        <span className='text-muted-foreground text-xs'>
                          {competency.score_percentage}% of {competency.attainment_threshold_percentage}%
                        </span>
                      )}
                      <Badge variant={competency.status === 'ATTAINED' ? 'default' : competency.status === 'NOT_ATTAINED' ? 'destructive' : 'secondary'}>
                        {STATUS_LABEL[competency.status] ?? competency.status}
                      </Badge>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
}
