'use client';

import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { STALE_TIMES } from '@/lib/query-client';
import { getEnrollmentCompetencyAttainmentOptions } from '@/services/client/@tanstack/react-query.gen';
import type { CourseCompetencyAttainment } from '@/services/client/types.gen';

const STATUS: Record<NonNullable<CourseCompetencyAttainment['status']>, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  ATTAINED: { label: 'Attained', variant: 'default' },
  NOT_ATTAINED: { label: 'Not attained', variant: 'destructive' },
  INSUFFICIENT_EVIDENCE: { label: 'Needs more evidence', variant: 'secondary' },
  NO_EVIDENCE_MAPPED: { label: 'No evidence mapped', variant: 'outline' },
};

/** Where a learner stands on each competency of the course, from the evidence its tasks map. */
export function CompetencyAttainmentPanel({ courseId, enrollmentId }: { courseId: string; enrollmentId: string }) {
  const query = useQuery({
    ...getEnrollmentCompetencyAttainmentOptions({ path: { courseUuid: courseId, enrollmentUuid: enrollmentId } }),
    enabled: Boolean(courseId && enrollmentId),
    staleTime: STALE_TIMES.live,
  });
  const rows = query.data?.data ?? [];

  return (
    <section className='space-y-2' aria-labelledby='competency-attainment-heading'>
      <h3 id='competency-attainment-heading' className='text-sm font-semibold'>
        Competencies
      </h3>
      {query.isLoading ? (
        <Skeleton className='h-16 w-full' />
      ) : query.isError || rows.length === 0 ? (
        <p className='text-muted-foreground text-sm'>
          {query.isError ? 'Could not load the competencies.' : 'This course has no competencies yet.'}
        </p>
      ) : (
        <ul className='divide-y rounded-md border'>
          {rows.map(row => {
            const status = STATUS[row.status ?? 'NO_EVIDENCE_MAPPED'];
            const graded = (row.evidence ?? []).filter(piece => piece.percentage != null);
            return (
              <li key={row.competency_uuid} className='space-y-1 px-3 py-2'>
                <div className='flex flex-wrap items-center justify-between gap-2'>
                  <span className='text-sm font-medium'>{row.competency_name}</span>
                  <span className='flex items-center gap-2'>
                    {row.score_percentage != null && (
                      <span className='text-muted-foreground text-xs'>
                        {row.score_percentage}% of {row.attainment_threshold_percentage}%
                      </span>
                    )}
                    <Badge variant={status.variant}>{status.label}</Badge>
                  </span>
                </div>
                <p className='text-muted-foreground text-xs'>
                  {graded.length}/{row.evidence?.length ?? 0} evidence graded · {row.qualifying_tasks} of{' '}
                  {row.minimum_qualifying_tasks} task{row.minimum_qualifying_tasks === 1 ? '' : 's'} reach the threshold
                  {row.graded_tasks != null && row.graded_tasks !== row.qualifying_tasks ? ` (${row.graded_tasks} graded)` : ''} · {row.evidence_aggregation}
                  {row.required_sources_met === false ? ' · a required source is below its minimum' : ''}
                  {row.final_evidence_required ? (row.final_evidence_present ? ' · final evidence in' : ' · final evidence pending') : ''}
                  {row.required_for_completion ? ' · required to pass' : ''}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
