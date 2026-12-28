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
import type { CourseAssessmentPreview as ApiPreview } from '@/services/client/types.gen';
import { DecisionCard, normalizeSimulation, type Simulation } from './course-assessment-scenarios';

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
/**
 * The free-form simulator: an imagined learner's default score, attendance and per-task overrides,
 * run through the gradebook's own rules. The named edge-case scenarios live on the Policy step's
 * "Try it out" tab; validation, structure and the matrix have their own, richer views, so this
 * panel carries the simulator alone (client feedback, 28 Dec).
 */
export function CourseSimulatorPanel({ courseUuid }: { courseUuid: string }) {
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
  return <Simulator courseUuid={courseUuid} preview={preview} />;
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
            <DecisionCard result={result} />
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
