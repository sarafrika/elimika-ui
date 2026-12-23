'use client';

import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getErrorMessage } from '@/lib/error-utils';
import { simulateCourseAssessmentMutation } from '@/services/client/@tanstack/react-query.gen';
import type { CourseAssessmentSimulation as ApiSimulation, ScenarioEnum } from '@/services/client/types.gen';

export const SCENARIOS: { id: ScenarioEnum; title: string }[] = [
  { id: 'perfect', title: 'Everything done well' },
  { id: 'mandatory_criterion', title: 'High score, one mandatory criterion missed' },
  { id: 'missing_task', title: 'A mandatory task is missing' },
  { id: 'low_ratings', title: 'Low performance ratings' },
  { id: 'competency_short', title: 'One competency not shown often enough' },
  { id: 'excused_all', title: 'Excused from every session' },
  { id: 'rejected', title: 'Last attempt rejected' },
  { id: 'reassessment', title: 'Failed, then passed on retake' },
];

export const OUTCOME_LABEL: Record<string, string> = {
  pass: 'Pass',
  fail: 'Fail',
  mandatory_fail: 'Mandatory fail',
  completion_held: 'Completion held',
  incomplete: 'Incomplete',
};

export const REQUIREMENT_LABEL: Record<string, string> = {
  met: 'Met',
  not_met: 'Not met',
  held: 'Held',
  incomplete: 'Incomplete',
  left_out: 'Left out',
  practice: 'Practice',
};

export type SimReason = { code: string; text: string; fix: string; subject_type: string; subject_uuid: string | null };
export type SimTask = {
  line_item_uuid: string;
  title: string;
  formative: boolean;
  required: boolean;
  must_pass: boolean;
  pass_mark_percentage: number | null;
  attempt: number;
  missing: boolean;
  late: boolean;
  capped: boolean;
  gate_failed: boolean;
  percentage: number | null;
  counted_percentage: number | null;
  below_pass_mark: boolean;
  requirement: string;
};
export type SimComponent = {
  uuid: string;
  title: string;
  weight_percentage: number | null;
  attendance: boolean;
  must_pass: boolean;
  pass_mark_percentage: number | null;
  percentage: number | null;
  contribution_percentage: number | null;
  requirement: string;
  tasks: SimTask[];
};
export type SimCompetency = {
  competency_uuid: string;
  competency_name: string;
  score_percentage: number | null;
  attainment_threshold_percentage: number | null;
  status: string;
};
export type Simulation = {
  scenario: string | null;
  scenario_note: string | null;
  headline: string;
  outcome: string;
  result: string;
  final_grade: number | null;
  pass_mark_percentage: number | null;
  academic_decision: string;
  competencies_attained: number;
  competencies_total: number;
  components: SimComponent[];
  reasons: SimReason[];
  competencies: SimCompetency[];
};

export function normalizeSimulation(api: ApiSimulation): Simulation {
  return {
    scenario: api.scenario ?? null,
    scenario_note: api.scenario_note ?? null,
    headline: api.headline ?? '',
    outcome: api.outcome ?? 'incomplete',
    result: api.result ?? 'IN_PROGRESS',
    final_grade: api.final_grade ?? null,
    pass_mark_percentage: api.pass_mark_percentage ?? null,
    academic_decision: api.academic_decision ?? 'Incomplete',
    competencies_attained: api.competencies_attained ?? 0,
    competencies_total: api.competencies_total ?? 0,
    components: (api.components ?? []).map(component => ({
      uuid: component.uuid ?? '',
      title: component.title ?? 'Component',
      weight_percentage: component.weight_percentage ?? null,
      attendance: Boolean(component.attendance),
      must_pass: Boolean(component.must_pass),
      pass_mark_percentage: component.pass_mark_percentage ?? null,
      percentage: component.percentage ?? null,
      contribution_percentage: component.contribution_percentage ?? null,
      requirement: component.requirement ?? 'met',
      tasks: (component.tasks ?? []).map(task => ({
        line_item_uuid: task.line_item_uuid ?? '',
        title: task.title ?? 'Task',
        formative: Boolean(task.formative),
        required: task.required !== false,
        must_pass: Boolean(task.must_pass),
        pass_mark_percentage: task.pass_mark_percentage ?? null,
        attempt: task.attempt ?? 1,
        missing: Boolean(task.missing),
        late: Boolean(task.late),
        capped: Boolean(task.capped),
        gate_failed: Boolean(task.gate_failed),
        percentage: task.percentage ?? null,
        counted_percentage: task.counted_percentage ?? null,
        below_pass_mark: Boolean(task.below_pass_mark),
        requirement: task.requirement ?? 'met',
      })),
    })),
    reasons: (api.reasons ?? []).map(reason => ({
      code: reason.code ?? '',
      text: reason.text ?? '',
      fix: reason.fix ?? '',
      subject_type: reason.subject_type ?? '',
      subject_uuid: reason.subject_uuid ?? null,
    })),
    competencies: (api.competencies ?? []).map(competency => ({
      competency_uuid: competency.competency_uuid ?? '',
      competency_name: competency.competency_name ?? 'Competency',
      score_percentage: competency.score_percentage ?? null,
      attainment_threshold_percentage: competency.attainment_threshold_percentage ?? null,
      status: competency.status ?? 'NO_EVIDENCE_MAPPED',
    })),
  };
}

const pct = (value: number | null | undefined) => (value == null ? '–' : `${value}%`);

const outcomeVariant = (outcome: string) => (outcome === 'pass' ? 'default' : outcome === 'incomplete' ? 'secondary' : 'destructive');

/** The decision for one run: the headline, the four figures, what is holding it and the maths behind it. */
export function DecisionCard({ result, trace = true }: { result: Simulation; trace?: boolean }) {
  return (
    <div className='space-y-3'>
      <div className='rounded-md border px-3 py-3'>
        <p className='font-medium'>{result.headline}</p>
        {result.scenario_note && <p className='text-muted-foreground mt-1 text-xs'>{result.scenario_note}</p>}
        <dl className='mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4'>
          <div>
            <dt className='text-muted-foreground text-xs'>academic score{result.pass_mark_percentage != null ? ` (pass mark ${result.pass_mark_percentage}%)` : ''}</dt>
            <dd className='text-xl font-semibold'>{pct(result.final_grade)}</dd>
          </div>
          <div>
            <dt className='text-muted-foreground text-xs'>academic decision</dt>
            <dd className='text-xl font-semibold'>{result.academic_decision}</dd>
          </div>
          <div>
            <dt className='text-muted-foreground text-xs'>completion</dt>
            <dd>
              <Badge variant={outcomeVariant(result.outcome)}>{OUTCOME_LABEL[result.outcome] ?? result.outcome}</Badge>
            </dd>
          </div>
          <div>
            <dt className='text-muted-foreground text-xs'>competencies attained</dt>
            <dd className='text-xl font-semibold'>
              {result.competencies_attained} of {result.competencies_total}
            </dd>
          </div>
        </dl>
      </div>

      {result.outcome === 'pass' ? (
        <p className='text-muted-foreground text-sm'>Nothing is outstanding.</p>
      ) : (
        <div>
          <h4 className='mb-1 text-sm font-semibold'>What is holding it, and what to do</h4>
          <ul className='divide-y rounded-md border'>
            {result.reasons.map(reason => (
              <li key={`${reason.code}-${reason.subject_uuid ?? ''}`} className='px-3 py-2 text-sm'>
                <p>{reason.text}</p>
                <p className='text-muted-foreground text-xs'>{reason.fix}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {trace && (
        <details className='rounded-md border px-3 py-2 text-sm'>
          <summary className='cursor-pointer'>How the number was worked out</summary>
          <div className='mt-2 space-y-3'>
            <div className='overflow-x-auto rounded-md border'>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Component</TableHead>
                    <TableHead className='text-right'>Weight</TableHead>
                    <TableHead className='text-right'>Score</TableHead>
                    <TableHead className='text-right'>Adds to course score</TableHead>
                    <TableHead>Requirement</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.components.map(component => (
                    <TableRow key={component.uuid}>
                      <TableCell>
                        {component.title}
                        {component.must_pass && (
                          <span className='text-muted-foreground text-xs'> · must pass{component.pass_mark_percentage != null ? ` ≥ ${component.pass_mark_percentage}%` : ''}</span>
                        )}
                      </TableCell>
                      <TableCell className='text-right'>{pct(component.weight_percentage)}</TableCell>
                      <TableCell className='text-right'>{component.requirement === 'left_out' ? 'Left out' : pct(component.percentage)}</TableCell>
                      <TableCell className='text-right'>{pct(component.contribution_percentage)}</TableCell>
                      <TableCell>
                        <Badge variant={component.requirement === 'met' ? 'default' : component.requirement === 'left_out' ? 'secondary' : 'destructive'}>
                          {REQUIREMENT_LABEL[component.requirement] ?? component.requirement}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className='overflow-x-auto rounded-md border'>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Task</TableHead>
                    <TableHead className='text-right'>Attempt</TableHead>
                    <TableHead className='text-right'>Score</TableHead>
                    <TableHead className='text-right'>Counted</TableHead>
                    <TableHead>Requirement</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.components
                    .filter(component => !component.attendance)
                    .flatMap(component => component.tasks)
                    .map(task => (
                      <TableRow key={task.line_item_uuid}>
                        <TableCell>
                          {task.title}
                          <span className='text-muted-foreground text-xs'>
                            {task.formative ? ' · formative' : ''}
                            {!task.required ? ' · optional' : ''}
                            {task.must_pass ? ` · must pass${task.pass_mark_percentage != null ? ` ≥ ${task.pass_mark_percentage}%` : ''}` : ''}
                            {task.late ? ' · late' : ''}
                            {task.capped ? ' · capped' : ''}
                            {task.gate_failed ? ' · criterion minimum missed' : ''}
                          </span>
                        </TableCell>
                        <TableCell className='text-right'>{task.missing ? '–' : `#${task.attempt}`}</TableCell>
                        <TableCell className='text-right'>{task.missing ? 'Missing' : pct(task.percentage)}</TableCell>
                        <TableCell className='text-right'>{task.formative ? '–' : task.counted_percentage == null ? '–' : pct(task.counted_percentage)}</TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              task.requirement === 'met' ? 'default' : task.requirement === 'not_met' || task.requirement === 'incomplete' ? 'destructive' : 'secondary'
                            }
                          >
                            {REQUIREMENT_LABEL[task.requirement] ?? task.requirement}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </div>
          </div>
        </details>
      )}
    </div>
  );
}

/**
 * The policy step's "Try it out" tab: a sample learner is put through one of eight situations by the
 * same engine that grades real learners, and the decision is explained with reasons, fixes and the maths.
 */
export function CourseAssessmentScenarios({ courseUuid }: { courseUuid: string }) {
  const [scenario, setScenario] = useState<ScenarioEnum>('mandatory_criterion');
  const [result, setResult] = useState<Simulation | null>(null);
  const simulate = useMutation(simulateCourseAssessmentMutation());
  const { mutateAsync } = simulate;

  useEffect(() => {
    let cancelled = false;
    mutateAsync({ path: { courseUuid }, body: { scenario } })
      .then(response => {
        if (cancelled) return;
        if (response.error || response.success === false || !response.data) {
          throw new Error(getErrorMessage(response, 'Could not run the simulation.'));
        }
        setResult(normalizeSimulation(response.data));
      })
      .catch(() => {
        if (!cancelled) setResult(null);
      });
    return () => {
      cancelled = true;
    };
  }, [courseUuid, scenario, mutateAsync]);

  return (
    <div className='space-y-4'>
      <div>
        <h3 className='text-sm font-semibold'>Choose a situation</h3>
        <p className='text-muted-foreground text-sm'>A sample learner is scored by the same engine that grades real learners.</p>
      </div>
      <div className='grid gap-2 sm:grid-cols-2 lg:grid-cols-4' role='group' aria-label='Situations'>
        {SCENARIOS.map(item => (
          <button
            key={item.id}
            type='button'
            aria-pressed={scenario === item.id}
            onClick={() => setScenario(item.id)}
            className={`rounded-md border px-3 py-2 text-left text-sm transition ${
              scenario === item.id ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-muted'
            }`}
          >
            {item.title}
          </button>
        ))}
      </div>
      {simulate.isError && <p className='text-destructive text-xs'>{getErrorMessage(simulate.error, 'Could not run the simulation.')}</p>}
      {!result ? simulate.isPending ? <Skeleton className='h-40 w-full' /> : null : <DecisionCard result={result} />}
    </div>
  );
}
