'use client';

import { useQuery } from '@tanstack/react-query';
import { Columns3, Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getErrorMessage } from '@/lib/error-utils';
import { STALE_TIMES } from '@/lib/query-client';
import { cn } from '@/lib/utils';
import {
  getCourseBlueprintOptions,
  getCourseCompetencyMatrixOptions,
} from '@/services/client/@tanstack/react-query.gen';
import { exportCourseBlueprint, exportCourseCompetencyMatrix } from '@/services/client/sdk.gen';
import type { CourseBlueprint, CourseCompetencyMatrix } from '@/services/client/types.gen';

/** Saves CSV text the API returned as a file. */
async function saveCsv(load: () => Promise<{ data?: unknown; error?: unknown }>, filename: string) {
  try {
    const response = await load();
    if (response.error || typeof response.data !== 'string') {
      throw new Error(getErrorMessage(response.error, 'Could not export the file.'));
    }
    const url = URL.createObjectURL(new Blob([response.data], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast.success(`Exported ${filename}`);
  } catch (error) {
    toast.error(getErrorMessage(error, 'Could not export the file.'));
  }
}

const pct = (value: number | undefined) => `${Number(value ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;

function Figures({ items }: { items: [string, string][] }) {
  return (
    <div className='grid grid-cols-2 gap-2 sm:grid-cols-4'>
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
 * The assessment blueprint as in the studio: one row per task with column groups to switch between,
 * a column picker, and a CSV export of every column.
 */
export function CourseBlueprintPane({ courseUuid, filePrefix }: { courseUuid: string; filePrefix: string }) {
  const query = useQuery({
    ...getCourseBlueprintOptions({ path: { courseUuid } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
    refetchOnMount: 'always',
  });
  const [group, setGroup] = useState('Summary');
  const [picked, setPicked] = useState<string[] | null>(null);
  const data = query.data?.data as CourseBlueprint | undefined;

  const columns = useMemo(() => {
    const all = data?.columns ?? [];
    const keys = picked ?? data?.groups?.find(item => item.name === group)?.keys ?? [];
    return keys.map(key => all.find(column => column.key === key)).filter(column => column !== undefined);
  }, [data, group, picked]);

  if (query.isLoading) return <Skeleton className='h-48 w-full' />;
  if (query.isError || !data) {
    return <p className='text-destructive text-sm'>{getErrorMessage(query.error ?? query.data, 'Could not load the blueprint.')}</p>;
  }

  const choosable = (data.columns ?? []).filter(column => column.key !== 'task');
  const shown = picked ?? data.groups?.find(item => item.name === group)?.keys ?? [];
  const toggle = (key: string) => {
    const next = shown.includes(key) ? shown.filter(item => item !== key) : [...shown, key];
    // Keep the export order whatever order the boxes were ticked in.
    setPicked(choosable.map(column => column.key ?? '').filter(item => next.includes(item)));
  };

  return (
    <div className='space-y-4'>
      <Figures
        items={[
          [pct(data.weight_allocated), 'course weight allocated'],
          [String(data.tasks ?? 0), 'tasks'],
          [String(data.evidence_links ?? 0), 'evidence links'],
          [String(data.blocking_checks ?? 0), 'blocking checks'],
        ]}
      />
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex flex-wrap gap-1.5' role='group' aria-label='Column groups'>
          {(data.groups ?? []).map(item => {
            const active = !picked && item.name === group;
            return (
              <Button
                key={item.name}
                type='button'
                size='sm'
                variant={active ? 'default' : 'outline'}
                aria-pressed={active}
                onClick={() => {
                  setGroup(item.name ?? 'Summary');
                  setPicked(null);
                }}
              >
                {item.name}
              </Button>
            );
          })}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type='button' size='sm' variant={picked ? 'default' : 'outline'}>
                <Columns3 className='h-4 w-4' /> Choose columns
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align='start' className='max-h-80 overflow-y-auto'>
              <DropdownMenuLabel>Columns after Task</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {choosable.map(column => (
                <DropdownMenuCheckboxItem
                  key={column.key}
                  checked={shown.includes(column.key ?? '')}
                  onSelect={event => event.preventDefault()}
                  onCheckedChange={() => toggle(column.key ?? '')}
                >
                  {column.label}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <Button
          type='button'
          size='sm'
          variant='outline'
          onClick={() =>
            void saveCsv(() => exportCourseBlueprint({ path: { courseUuid }, parseAs: 'text' }), `${filePrefix}-blueprint.csv`)
          }
        >
          <Download className='h-4 w-4' /> Export all columns (CSV)
        </Button>
      </div>
      <div className='overflow-x-auto rounded-md border'>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className='bg-background sticky left-0 min-w-48'>Task</TableHead>
              {columns.map(column => (
                <TableHead key={column.key} className='min-w-28'>
                  {column.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {(data.rows ?? []).length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length + 1} className='text-muted-foreground text-sm'>
                  No tasks yet. Add them in the Assessment tasks step.
                </TableCell>
              </TableRow>
            ) : (
              (data.rows ?? []).map((row, index) => (
                <TableRow key={row.line_item_uuid ?? `attendance-${index}`}>
                  <TableCell className='bg-background sticky left-0 align-top font-medium whitespace-normal'>{row.cells?.task}</TableCell>
                  {columns.map(column => {
                    const value = row.cells?.[column.key ?? ''] ?? '';
                    if (column.key === 'validation') {
                      return (
                        <TableCell key={column.key} className='align-top whitespace-normal'>
                          {row.ready ? (
                            <Badge variant='secondary'>Ready</Badge>
                          ) : (
                            <span className='space-x-1'>
                              <Badge variant='destructive'>Check</Badge>
                              <span className='text-xs'>{value}</span>
                            </span>
                          )}
                        </TableCell>
                      );
                    }
                    return (
                      <TableCell
                        key={column.key}
                        className={cn('align-top text-sm whitespace-normal', column.key === 'effective' && 'font-semibold')}
                      >
                        {value}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      <p className='text-muted-foreground text-xs'>Rows describe {data.version_label}.</p>
    </div>
  );
}

/**
 * The competency matrix as in the studio: each competency against the tasks that will give evidence
 * for it, laid out by lesson or by task. Planned coverage only; learner results are elsewhere.
 */
export function CourseCompetencyMatrixPane({ courseUuid, filePrefix }: { courseUuid: string; filePrefix: string }) {
  const query = useQuery({
    ...getCourseCompetencyMatrixOptions({ path: { courseUuid } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
    refetchOnMount: 'always',
  });
  const [byLesson, setByLesson] = useState(true);

  if (query.isLoading) return <Skeleton className='h-48 w-full' />;
  const data = query.data?.data as CourseCompetencyMatrix | undefined;
  if (query.isError || !data) {
    return <p className='text-destructive text-sm'>{getErrorMessage(query.error ?? query.data, 'Could not load the matrix.')}</p>;
  }

  const tasks = data.tasks ?? [];
  const columns = byLesson
    ? (data.lessons ?? []).map(lesson => ({
        key: lesson.lesson_uuid ?? '',
        label: `Lesson ${lesson.lesson_number}: ${lesson.title ?? ''}`,
        tasks: tasks.filter(task => task.lesson_uuid === lesson.lesson_uuid),
      }))
    : tasks.map(task => ({ key: task.line_item_uuid ?? '', label: `${task.code} · ${task.title ?? ''}`, tasks: [task] }));

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex gap-1.5' role='group' aria-label='Matrix columns'>
          {[
            [true, 'By lesson'],
            [false, 'By task'],
          ].map(([value, label]) => (
            <Button
              key={String(label)}
              type='button'
              size='sm'
              variant={byLesson === value ? 'default' : 'outline'}
              aria-pressed={byLesson === value}
              onClick={() => setByLesson(Boolean(value))}
            >
              {label}
            </Button>
          ))}
        </div>
        <Button
          type='button'
          size='sm'
          variant='outline'
          onClick={() =>
            void saveCsv(
              () => exportCourseCompetencyMatrix({ path: { courseUuid }, parseAs: 'text' }),
              `${filePrefix}-competency-matrix.csv`
            )
          }
        >
          <Download className='h-4 w-4' /> Export matrix (CSV)
        </Button>
      </div>
      <p className='bg-muted/50 rounded-md border px-3 py-2 text-sm'>
        <b>Planned coverage, not learner results.</b> Each box is a task that will give evidence. A thick border marks a required
        source. Dashed means nothing is planned. &ldquo;Final&rdquo; marks final assessment evidence.
      </p>
      {(data.competencies ?? []).length === 0 ? (
        <p className='text-muted-foreground text-sm'>No competencies yet. Add them in the Competencies step.</p>
      ) : (
        <div className='overflow-x-auto rounded-md border'>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className='bg-background sticky left-0 min-w-48'>Competency</TableHead>
                <TableHead className='min-w-36'>Coverage</TableHead>
                {columns.map(column => (
                  <TableHead key={column.key} className='min-w-36 whitespace-normal'>
                    {column.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data.competencies ?? []).map(competency => (
                <TableRow key={competency.uuid}>
                  <TableCell className='bg-background sticky left-0 align-top whitespace-normal'>
                    <p className='font-medium'>{competency.name}</p>
                    <p className='text-muted-foreground text-xs'>
                      {competency.code} · {pct(competency.attainment_threshold_percentage)} threshold
                      {competency.required_for_completion ? ', needed for completion' : ''}
                    </p>
                  </TableCell>
                  <TableCell className='align-top text-sm whitespace-normal'>
                    <p>
                      <b>{competency.planned_tasks ?? 0} planned</b> / min {competency.minimum_qualifying_tasks}
                    </p>
                    <Badge variant={competency.coverage_ok ? 'secondary' : 'destructive'}>{competency.coverage_ok ? 'Ready' : 'Gap'}</Badge>
                    {competency.final_evidence_required && (
                      <p className='text-muted-foreground text-xs'>
                        {competency.final_evidence_mapped ? 'Final evidence planned' : 'Final evidence missing'}
                      </p>
                    )}
                  </TableCell>
                  {columns.map(column => {
                    const cells = column.tasks
                      .map(task => ({ task, cell: competency.cells?.find(cell => cell.line_item_uuid === task.line_item_uuid) }))
                      .filter(item => item.cell);
                    return (
                      <TableCell key={column.key} className='align-top'>
                        {cells.length === 0 ? (
                          <span className='text-muted-foreground block rounded-md border border-dashed px-2 py-1 text-xs'>None</span>
                        ) : (
                          <div className='space-y-1'>
                            {cells.map(({ task, cell }) => (
                              <div
                                key={task.line_item_uuid}
                                className={cn('rounded-md border px-2 py-1 text-xs', cell?.required && 'border-primary border-2')}
                              >
                                <p className='font-medium'>
                                  {task.code}
                                  {task.final_assessment ? ' · Final' : ''}
                                </p>
                                <p className='text-muted-foreground'>{(cell?.sources ?? []).join(', ')}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
