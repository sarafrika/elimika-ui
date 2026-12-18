'use client';

import { useQuery } from '@tanstack/react-query';
import { BookOpenCheck, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { getErrorMessage } from '@/lib/error-utils';
import { STALE_TIMES } from '@/lib/query-client';
import { getCourseLearningOutcomesOptions } from '@/services/client/@tanstack/react-query.gen';

type MasterRubricRow = {
  competency: string;
  outcomes: number[];
  rubrics: { uuid: string; title: string }[];
};

/**
 * The course's master rubric, read from its learning outcomes: every competency the course builds,
 * the outcomes it serves, and the rubrics (criteria, scales and descriptors) that evidence it. Rubrics
 * are authored in the rubric library and linked on the Competencies step.
 */
export function CourseMasterRubricSection({ courseUuid }: { courseUuid?: string }) {
  const query = useQuery({
    ...getCourseLearningOutcomesOptions({ path: { uuid: courseUuid ?? '' } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
  });
  const failed = query.isError || Boolean(query.data?.error) || query.data?.success === false;

  const rows = useMemo<MasterRubricRow[]>(() => {
    const byCompetency = new Map<string, MasterRubricRow>();
    for (const [index, outcome] of (failed ? [] : (query.data?.data ?? [])).entries()) {
      for (const competency of outcome.competencies ?? []) {
        const name = competency.skill_name ?? 'Competency';
        const row = byCompetency.get(name) ?? { competency: name, outcomes: [], rubrics: [] };
        if (!row.outcomes.includes(index + 1)) row.outcomes.push(index + 1);
        for (const rubric of competency.rubrics ?? []) {
          if (rubric.uuid && !row.rubrics.some(item => item.uuid === rubric.uuid)) {
            row.rubrics.push({ uuid: rubric.uuid, title: rubric.title || 'Untitled rubric' });
          }
        }
        byCompetency.set(name, row);
      }
    }
    return [...byCompetency.values()];
  }, [failed, query.data]);
  const rubricCount = new Set(rows.flatMap(row => row.rubrics.map(rubric => rubric.uuid))).size;

  return (
    <Card>
      <CardHeader className='flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between'>
        <div className='flex items-start gap-2'>
          <BookOpenCheck className='text-primary mt-0.5 h-4 w-4 shrink-0' />
          <div className='space-y-1'>
            <CardTitle className='text-base'>Course master rubric</CardTitle>
            <CardDescription>
              Every rubric linked to a competency of this course, grouped by competency. These are
              the reusable criteria, rating scales and descriptors that assessment tasks pick from.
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
        {query.isLoading ? (
          <div className='space-y-2' aria-busy='true'>
            <Skeleton className='h-14 w-full' />
            <Skeleton className='h-14 w-full' />
          </div>
        ) : failed ? (
          <EmptyState
            variant='compact'
            title='Could not load the master rubric'
            description={getErrorMessage(query.error ?? query.data, 'Try again in a moment.')}
            action={
              <Button type='button' variant='outline' size='sm' onClick={() => void query.refetch()}>
                Try again
              </Button>
            }
          />
        ) : rows.length === 0 ? (
          <EmptyState
            variant='compact'
            title='No master rubric yet'
            description='Add competencies under the learning outcomes and link a rubric to each one.'
          />
        ) : (
          <div className='space-y-3'>
            <p className='text-muted-foreground text-sm'>
              {rows.length} {rows.length === 1 ? 'competency' : 'competencies'}, {rubricCount}{' '}
              {rubricCount === 1 ? 'rubric' : 'rubrics'}.
            </p>
            <ul className='flex flex-col gap-2'>
              {rows.map(row => (
                <li
                  key={row.competency}
                  className='grid gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:items-start'
                >
                  <div className='min-w-0'>
                    <p className='text-sm font-semibold'>{row.competency}</p>
                    <p className='text-muted-foreground text-xs'>
                      Outcome{row.outcomes.length === 1 ? '' : 's'} {row.outcomes.join(', ')}
                    </p>
                  </div>
                  <div className='flex flex-wrap items-center gap-1.5'>
                    {row.rubrics.length === 0 ? (
                      <Badge variant='outlineWarning'>No rubric linked</Badge>
                    ) : (
                      row.rubrics.map(rubric => (
                        <Button
                          key={rubric.uuid}
                          asChild
                          type='button'
                          variant='outline'
                          size='sm'
                          className='h-7'
                        >
                          <Link href={`/dashboard/course-creator/rubrics/${rubric.uuid}`}>
                            {rubric.title}
                          </Link>
                        </Button>
                      ))
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
