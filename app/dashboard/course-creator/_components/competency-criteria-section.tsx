'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Hammer, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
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
import { Textarea } from '@/components/ui/textarea';
import { getErrorMessage } from '@/lib/error-utils';
import {
  addCompetencyCriterionMutation,
  createMasterRubricMutation,
  getCourseAssessmentPreviewQueryKey,
  getCourseEvaluationQueryKey,
  getCourseLearningOutcomesQueryKey,
  replaceCriterionCompetencyLinksMutation,
  updateScoringLevelMutation,
} from '@/services/client/@tanstack/react-query.gen';
import { type EvaluationCriterion, type EvaluationRubric, useCourseEvaluation } from './course-evaluation-section';

/**
 * The studio's "Criteria and rubrics" view of a competency: the criteria of its rubrics that give it
 * evidence, with ratings across; build a rubric for it; add a criterion to the rubric, linked to the
 * competency as it is made; map one of the rubric's other criteria to it. Saved competencies only, since
 * the links live on the server.
 */
export function CompetencyCriteriaSection({
  courseUuid,
  competencyUuid,
  competencyName,
  competencyCode,
  threshold,
  rubricUuids,
  disabled,
  onRubricBuilt,
}: {
  courseUuid: string;
  competencyUuid: string;
  competencyName: string;
  competencyCode: string;
  threshold: number;
  rubricUuids: string[];
  disabled?: boolean;
  onRubricBuilt?: (rubric: { uuid: string; title: string }) => void;
}) {
  const client = useQueryClient();
  const { query, rubrics } = useCourseEvaluation(courseUuid);
  const mine = useMemo(() => rubrics.filter(rubric => rubricUuids.includes(rubric.uuid)), [rubrics, rubricUuids]);
  const [chosen, setChosen] = useState<string | null>(null);
  const rubric = mine.find(item => item.uuid === chosen) ?? mine[0];
  const [adding, setAdding] = useState(false);
  const build = useMutation(createMasterRubricMutation());
  const map = useMutation(replaceCriterionCompetencyLinksMutation());
  const [mapping, setMapping] = useState<string | null>(null);

  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: getCourseEvaluationQueryKey({ path: { courseUuid } }) }),
      client.invalidateQueries({ queryKey: getCourseLearningOutcomesQueryKey({ path: { uuid: courseUuid } }) }),
      client.invalidateQueries({ queryKey: getCourseAssessmentPreviewQueryKey({ path: { courseUuid } }) }),
    ]);
  };

  const buildRubric = async () => {
    const title = `${competencyName.trim() || 'Competency'} rubric`;
    try {
      const response = await build.mutateAsync({ path: { courseUuid }, body: { title, competency_uuids: [competencyUuid] } });
      if (response.error || response.success === false || !response.data) throw new Error(getErrorMessage(response, 'Could not build the rubric.'));
      const made = (response.data.rubrics ?? []).find(item => item.title === title && !(item.criteria ?? []).length && (item.competency_uuids ?? []).includes(competencyUuid));
      toast.success(`${title} built with the default rating scale. Now add its criteria.`);
      await refresh();
      if (made?.uuid) {
        setChosen(made.uuid);
        onRubricBuilt?.({ uuid: made.uuid, title });
      }
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not build the rubric.'));
    }
  };

  /** Adds this competency to a criterion's links, keeping the links it already has. */
  const mapCriterion = async (criterion: EvaluationCriterion) => {
    setMapping(criterion.uuid);
    try {
      const response = await map.mutateAsync({
        path: { courseUuid, criteriaUuid: criterion.uuid },
        body: {
          links: [
            ...criterion.links.map(link => ({
              competency_uuid: link.competencyUuid,
              evidence_weight: link.evidenceWeight,
              required: link.required,
              minimum_percentage: link.minimumPercentage ?? undefined,
            })),
            { competency_uuid: competencyUuid, evidence_weight: 1, required: false },
          ],
        },
      });
      if (response.error || response.success === false) throw new Error(getErrorMessage(response, 'Could not map the criterion.'));
      toast.success(`${criterion.name} now gives evidence for ${competencyName}.`);
      await refresh();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not map the criterion.'));
    } finally {
      setMapping(null);
    }
  };

  if (query.isLoading) return <Skeleton className='h-24 w-full' />;

  const mapped = rubric ? rubric.criteria.filter(criterion => criterion.links.some(link => link.competencyUuid === competencyUuid)) : [];
  const unmapped = rubric ? rubric.criteria.filter(criterion => !criterion.links.some(link => link.competencyUuid === competencyUuid)) : [];
  const weightTotal = rubric?.weightTotal ?? null;

  return (
    <div className='space-y-3'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div>
          <p className='text-sm font-medium'>Criteria and rubrics</p>
          <p className='text-muted-foreground text-xs'>
            Each criterion you add becomes a criterion of the rubric, linked to {competencyName} as evidence. Reused in another
            competency, it can be configured for that one too.
          </p>
        </div>
        <div className='flex flex-wrap gap-1.5'>
          <Button type='button' variant='outline' size='sm' disabled={disabled || build.isPending} onClick={() => void buildRubric()}>
            {build.isPending ? <Spinner /> : <Hammer className='h-3.5 w-3.5' />}
            Build rubric
          </Button>
          <Button type='button' size='sm' disabled={disabled || !rubric} onClick={() => setAdding(true)}>
            <Plus className='h-3.5 w-3.5' /> Add criterion
          </Button>
        </div>
      </div>

      {!rubric ? (
        <p className='text-muted-foreground rounded-md border px-3 py-4 text-center text-sm'>
          No rubric for this competency yet. Build one from scratch, or link a rubric that already exists.
        </p>
      ) : (
        <>
          {mine.length > 1 && (
            <Select value={rubric.uuid} onValueChange={setChosen}>
              <SelectTrigger className='w-full max-w-sm' aria-label='Rubric'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {mine.map(item => (
                  <SelectItem key={item.uuid} value={item.uuid}>
                    Rubric {item.number} · {item.title} v{item.versionNumber}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <div className='flex flex-wrap gap-3 text-xs'>
            <span>
              <b>{mapped.length}</b> {mapped.length === 1 ? 'criterion mapped' : 'criteria mapped'} to {competencyCode || competencyName}
            </span>
            <span>
              <b>{rubric.criteria.length}</b> in Rubric {rubric.number} · {rubric.title} v{rubric.versionNumber}
            </span>
            <span className={weightTotal == null || Math.abs(weightTotal - 100) < 0.005 ? 'text-muted-foreground' : 'text-warning'}>
              Grading weights total <b>{weightTotal ?? 0}%</b>
            </span>
            {rubric.locked && <Badge variant='outline'>In use · frozen</Badge>}
          </div>
          {mapped.length === 0 ? (
            <p className='text-muted-foreground text-sm'>No criterion in this rubric is mapped to {competencyName}. Add one, or map one below.</p>
          ) : (
            <CriteriaGrid rubric={rubric} criteria={mapped} competencyUuid={competencyUuid} />
          )}
          {unmapped.length > 0 && (
            <details className='rounded-md border px-3 py-2 text-sm'>
              <summary className='cursor-pointer'>
                Not mapped to {competencyName}: {unmapped.length} other {unmapped.length === 1 ? 'criterion' : 'criteria'} in this rubric
              </summary>
              <ul className='mt-2 divide-y'>
                {unmapped.map(criterion => (
                  <li key={criterion.uuid} className='flex flex-wrap items-center justify-between gap-2 py-1.5'>
                    <span>
                      <span className='text-muted-foreground mr-1 font-mono text-xs'>{criterion.code}</span>
                      {criterion.name}
                      <span className='text-muted-foreground block text-xs'>
                        {criterion.links.length ? `Shows ${criterion.links.map(link => link.competencyName).join(', ')}` : 'No competency yet'}
                      </span>
                    </span>
                    <Button type='button' variant='outline' size='sm' className='h-7' disabled={disabled || mapping !== null} onClick={() => void mapCriterion(criterion)}>
                      {mapping === criterion.uuid ? <Spinner /> : null}
                      Map to {competencyCode || 'this competency'}
                    </Button>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className='text-muted-foreground text-xs'>
            <b>Two different weights.</b> Grading weights add up to 100% and decide the task score. Evidence weights are relative numbers that
            decide only the competency.
          </p>
        </>
      )}

      {adding && rubric && (
        <AddCriterionDialog
          courseUuid={courseUuid}
          competencyUuid={competencyUuid}
          competencyName={competencyName}
          threshold={threshold}
          rubric={rubric}
          onClose={() => setAdding(false)}
          onAdded={async () => {
            setAdding(false);
            await refresh();
          }}
        />
      )}
    </div>
  );
}

/** Criteria down, ratings across; a rating at or above the criterion's minimum is shaded. */
function CriteriaGrid({ rubric, criteria, competencyUuid }: { rubric: EvaluationRubric; criteria: EvaluationCriterion[]; competencyUuid: string }) {
  return (
    <div className='overflow-x-auto rounded-md border'>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className='min-w-44'>Criterion</TableHead>
            <TableHead className='min-w-40'>Grading and evidence</TableHead>
            {rubric.levels.map(level => (
              <TableHead key={level.uuid} className='min-w-36 text-xs'>
                {level.levelOrder} · {level.name}
                {level.points != null && <span className='text-muted-foreground'> ({level.points} pts)</span>}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {criteria.map(criterion => {
            const link = criterion.links.find(item => item.competencyUuid === competencyUuid);
            const floor = rubric.levels.find(level => level.levelOrder === criterion.minimumLevelOrder);
            return (
              <TableRow key={criterion.uuid}>
                <TableCell className='whitespace-normal align-top'>
                  <p className='text-muted-foreground font-mono text-xs'>{criterion.code}</p>
                  <p className='font-medium'>{criterion.name}</p>
                  {criterion.observableEvidence && <p className='text-muted-foreground text-xs'>{criterion.observableEvidence}</p>}
                </TableCell>
                <TableCell className='whitespace-normal align-top text-xs'>
                  <p>
                    Weight <b>{criterion.weightPercentage != null ? `${criterion.weightPercentage}%` : 'not set'}</b>
                  </p>
                  <p>
                    Minimum <b>{floor ? `at least ${floor.name}` : 'none'}</b>
                  </p>
                  {link && (
                    <p className='text-muted-foreground'>
                      Evidence ×{link.evidenceWeight}
                      {link.required ? ' · required' : ''}
                      {link.minimumPercentage != null ? ` · ≥${link.minimumPercentage}%` : ''}
                    </p>
                  )}
                </TableCell>
                {rubric.levels.map(level => {
                  const meets = floor != null && (level.points ?? 0) >= (floor.points ?? 0);
                  return (
                    <TableCell key={level.uuid} className={`whitespace-normal align-top text-xs ${meets ? 'bg-success/10' : ''}`}>
                      {criterion.descriptors[level.uuid] || <span className='text-muted-foreground italic'>No descriptor</span>}
                    </TableCell>
                  );
                })}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/** The studio's "Add a criterion": what is observed, each rating's descriptor, grading, and the evidence it gives the competency. */
function AddCriterionDialog({
  courseUuid,
  competencyUuid,
  competencyName,
  threshold,
  rubric,
  onClose,
  onAdded,
}: {
  courseUuid: string;
  competencyUuid: string;
  competencyName: string;
  threshold: number;
  rubric: EvaluationRubric;
  onClose: () => void;
  onAdded: () => Promise<void>;
}) {
  const remaining = Math.max(0, Math.round((100 - (rubric.weightTotal ?? 0)) * 100) / 100);
  const [name, setName] = useState('');
  const [observable, setObservable] = useState('');
  const [weight, setWeight] = useState(String(remaining));
  const [minimum, setMinimum] = useState('none');
  const [descriptors, setDescriptors] = useState<Record<string, string>>({});
  const [labels, setLabels] = useState<Record<string, string>>(() =>
    Object.fromEntries(rubric.levels.map(level => [level.uuid, level.name]))
  );
  const [evidenceWeight, setEvidenceWeight] = useState('1');
  const [sourceMinimum, setSourceMinimum] = useState('');
  const [required, setRequired] = useState(false);
  const add = useMutation(addCompetencyCriterionMutation());
  const renameLevel = useMutation(updateScoringLevelMutation());
  const weightOk = weight.trim() === '' || (Number(weight) >= 0 && Number(weight) <= 100);
  const sourceOk = sourceMinimum.trim() === '' || (Number(sourceMinimum) >= 0 && Number(sourceMinimum) <= 100);
  const problem =
    name.trim() === ''
      ? 'Name the criterion: one thing you can observe.'
      : !rubric.locked && rubric.levels.some(level => (labels[level.uuid] ?? '').trim() === '')
        ? 'Every rating needs a label.'
        : !weightOk
        ? 'The grading weight must be between 0 and 100.'
        : !(Number(evidenceWeight) > 0)
          ? 'The evidence weight must be positive.'
          : !sourceOk
            ? 'The source minimum must be between 0 and 100.'
            : null;

  const submit = async () => {
    if (problem) return;
    try {
      // The labels are the rubric's rating scale; a locked rubric keeps them (the backend would refuse).
      if (!rubric.locked) {
        for (const level of rubric.levels) {
          const label = (labels[level.uuid] ?? '').trim();
          if (!label || label === level.name) continue;
          const renamed = await renameLevel.mutateAsync({
            path: { rubricUuid: rubric.uuid, levelUuid: level.uuid },
            body: {
              rubric_uuid: rubric.uuid,
              name: label,
              points: level.points ?? 0,
              level_order: level.levelOrder,
              is_passing: level.passing,
            },
          });
          if (renamed.error || renamed.success === false) {
            throw new Error(getErrorMessage(renamed, `Could not rename the "${level.name}" rating.`));
          }
        }
      }
      const response = await add.mutateAsync({
        path: { courseUuid, competencyUuid },
        body: {
          rubric_uuid: rubric.uuid,
          name: name.trim(),
          observable_evidence: observable.trim() || undefined,
          weight_percentage: weight.trim() === '' ? undefined : Number(weight),
          minimum_level_order: minimum === 'none' ? undefined : Number(minimum),
          descriptors: rubric.levels
            .filter(level => (descriptors[level.uuid] ?? '').trim() !== '')
            .map(level => ({ level_uuid: level.uuid, description: (descriptors[level.uuid] ?? '').trim() })),
          evidence_weight: Number(evidenceWeight),
          required,
          minimum_percentage: sourceMinimum.trim() === '' ? undefined : Number(sourceMinimum),
        },
      });
      if (response.error || response.success === false) throw new Error(getErrorMessage(response, 'Could not add the criterion.'));
      toast.success(`${name.trim()} added to ${rubric.title} and linked to ${competencyName}.`);
      await onAdded();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not add the criterion.'));
    }
  };

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='max-h-[85vh] overflow-y-auto sm:max-w-2xl'>
        <DialogHeader>
          <DialogTitle>Add a criterion</DialogTitle>
          <DialogDescription>
            Into Rubric {rubric.number} · {rubric.title} v{rubric.versionNumber}, linked to {competencyName} as evidence.
          </DialogDescription>
        </DialogHeader>
        <div className='space-y-4'>
          <div className='grid gap-3 sm:grid-cols-2'>
            <div className='space-y-1.5 sm:col-span-2'>
              <Label htmlFor='crit-name'>Criterion</Label>
              <Input id='crit-name' placeholder='One thing you can observe, such as "Beat consistency"' value={name} onChange={event => setName(event.target.value)} />
            </div>
            <div className='space-y-1.5 sm:col-span-2'>
              <Label htmlFor='crit-observable'>Observable evidence</Label>
              <Textarea id='crit-observable' rows={2} placeholder='What a learner visibly does when they meet this' value={observable} onChange={event => setObservable(event.target.value)} />
            </div>
          </div>
          <fieldset className='space-y-2'>
            <legend className='text-sm font-medium'>Ratings: what you would see</legend>
            {[...rubric.levels].reverse().map(level => (
              <div key={level.uuid} className='grid grid-cols-[9rem_minmax(0,1fr)] items-start gap-2'>
                {rubric.locked ? (
                  <span className='pt-2 text-xs'>
                    <b>{level.levelOrder}</b> · {level.name}
                    {level.points != null ? ` (${level.points})` : ''}
                  </span>
                ) : (
                  <div className='space-y-0.5'>
                    <Input
                      aria-label={`Label for the ${level.points != null ? `${level.points}-point` : `#${level.levelOrder}`} rating`}
                      maxLength={100}
                      value={labels[level.uuid] ?? ''}
                      aria-invalid={(labels[level.uuid] ?? '').trim() === ''}
                      onChange={event => setLabels(current => ({ ...current, [level.uuid]: event.target.value }))}
                    />
                    <p className='text-muted-foreground text-right text-[11px]'>
                      {level.points != null ? `${level.points} pts` : `#${level.levelOrder}`}
                    </p>
                  </div>
                )}
                <Textarea
                  rows={2}
                  aria-label={`Description for ${labels[level.uuid] || level.name}`}
                  value={descriptors[level.uuid] ?? ''}
                  onChange={event => setDescriptors(current => ({ ...current, [level.uuid]: event.target.value }))}
                />
              </div>
            ))}
            {rubric.locked ? (
              <p className='text-muted-foreground text-xs'>
                The rating labels are frozen with this rubric version: graded work or a published course marks against it.
                To change them, create a new version in the Rubrics library and upgrade the course to it.
              </p>
            ) : (
              <p className='text-muted-foreground text-xs'>
                The labels are the rubric&apos;s rating scale, so a change shows on every criterion in {rubric.title}.
              </p>
            )}
          </fieldset>
          <div className='grid gap-3 sm:grid-cols-2'>
            <div className='space-y-1.5'>
              <Label htmlFor='crit-weight'>Grading weight (%)</Label>
              <Input id='crit-weight' type='number' min={0} max={100} step={0.01} value={weight} onChange={event => setWeight(event.target.value)} />
              <p className='text-muted-foreground text-xs'>All criteria in the rubric total 100%. {remaining}% is free.</p>
            </div>
            <div className='space-y-1.5'>
              <Label>Minimum rating</Label>
              <Select value={minimum} onValueChange={setMinimum}>
                <SelectTrigger aria-label='Minimum rating'>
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
            </div>
          </div>
          <fieldset className='space-y-2'>
            <legend className='text-sm font-medium'>Evidence for {competencyName}</legend>
            <div className='grid gap-3 sm:grid-cols-3'>
              <div className='space-y-1.5'>
                <Label htmlFor='crit-evidence'>Relative evidence weight</Label>
                <Input id='crit-evidence' type='number' min={0.01} step={0.01} value={evidenceWeight} onChange={event => setEvidenceWeight(event.target.value)} />
                <p className='text-muted-foreground text-xs'>Not a percentage of the course.</p>
              </div>
              <div className='space-y-1.5'>
                <Label htmlFor='crit-source-min'>Source minimum (%)</Label>
                <Input id='crit-source-min' type='number' min={0} max={100} placeholder={`Inherited: ${threshold}%`} value={sourceMinimum} onChange={event => setSourceMinimum(event.target.value)} />
              </div>
              <label className='flex items-center gap-2 self-end pb-5 text-sm'>
                <Checkbox checked={required} aria-label='This source is required' onCheckedChange={checked => setRequired(checked === true)} />
                This source is required
              </label>
            </div>
          </fieldset>
        </div>
        <DialogFooter>
          {problem && <p className='text-destructive mr-auto text-xs'>{problem}</p>}
          <Button type='button' variant='outline' onClick={onClose}>
            Cancel
          </Button>
          <Button type='button' disabled={add.isPending || Boolean(problem)} onClick={() => void submit()}>
            {add.isPending ? <Spinner /> : null}
            Add criterion
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
