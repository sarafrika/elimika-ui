'use client';

import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { STALE_TIMES } from '@/lib/query-client';
import {
  getCourseAssessmentsOptions,
  getLineItemsOptions,
} from '@/services/client/@tanstack/react-query.gen';
import type { CourseAssessment, CourseAssessmentLineItem } from '@/services/client/types.gen';
import { useOutcomeRubrics } from './outcome-rubrics-picker';

const MAX_LOOKUPS = 12;

/** The gradebook line item of a quiz or assignment in a course, with the component it sits under. */
export function useTaskLineItem(
  courseUuid: string | undefined,
  task: { assignmentUuid?: string; quizUuid?: string }
) {
  const componentsQuery = useQuery({
    ...getCourseAssessmentsOptions({ path: { courseUuid: courseUuid ?? '' }, query: { pageable: {} } }),
    enabled: Boolean(courseUuid && (task.assignmentUuid || task.quizUuid)),
    staleTime: STALE_TIMES.entity,
  });
  const components = useMemo(() => {
    const data: unknown = componentsQuery.data?.data;
    const rows = Array.isArray(data)
      ? (data as CourseAssessment[])
      : ((data as { content?: CourseAssessment[] } | undefined)?.content ?? []);
    return rows.filter(
      (component): component is CourseAssessment & { uuid: string } =>
        Boolean(component.uuid) && !component.sync_class_attendance
    );
  }, [componentsQuery.data]);
  const lineItemQueries = useQueries({
    queries: components.slice(0, MAX_LOOKUPS).map(component => ({
      ...getLineItemsOptions({ path: { courseUuid: courseUuid ?? '', assessmentUuid: component.uuid } }),
      enabled: Boolean(courseUuid),
      staleTime: STALE_TIMES.entity,
    })),
  });
  const found = useMemo(() => {
    for (const [index, query] of lineItemQueries.entries()) {
      const component = components[index];
      const items = Array.isArray(query.data?.data) ? (query.data.data as CourseAssessmentLineItem[]) : [];
      const item = items.find(entry =>
        task.quizUuid ? entry.quiz_uuid === task.quizUuid : entry.assignment_uuid === task.assignmentUuid
      );
      if (item?.uuid && component) return { item, component };
    }
    return null;
  }, [lineItemQueries, components, task.assignmentUuid, task.quizUuid]);
  return {
    loading: componentsQuery.isLoading || lineItemQueries.some(query => query.isPending),
    lineItem: found?.item ?? null,
    component: found?.component ?? null,
  };
}

/**
 * Every rubric a task is marked against, as set on its gradebook line item in the builder's
 * Grading panel. The task's own single rubric field only mirrors the first of them.
 */
export function TaskRubricsSummary({
  courseUuid,
  assignmentUuid,
  quizUuid,
}: {
  courseUuid?: string;
  assignmentUuid?: string;
  quizUuid?: string;
}) {
  const { loading, lineItem, component } = useTaskLineItem(courseUuid, { assignmentUuid, quizUuid });
  const master = useOutcomeRubrics(courseUuid);
  if (!courseUuid || (!assignmentUuid && !quizUuid)) return null;
  if (loading) return <Skeleton className='h-10 w-full' />;
  if (!lineItem || !component) return null;
  const rubricUuids = lineItem.rubric_uuids?.length ? lineItem.rubric_uuids : (component.rubric_uuids ?? []);
  const titleOf = (uuid: string) => master.options.find(option => option.uuid === uuid)?.title ?? 'Rubric';
  return (
    <div className='bg-muted/50 space-y-1.5 rounded-lg border px-3 py-2'>
      <p className='text-xs font-semibold'>
        Marked against {rubricUuids.length} rubric{rubricUuids.length === 1 ? '' : 's'} under{' '}
        {component.title}
        {lineItem.criteria?.length ? ` · ${lineItem.criteria.length} selected criteria` : ''}
      </p>
      {rubricUuids.length > 0 ? (
        <ol className='flex flex-wrap gap-1'>
          {rubricUuids.map((uuid, index) => (
            <li key={uuid}>
              <Badge variant='outline' className='gap-1'>
                <span className='text-muted-foreground'>{index + 1}.</span>
                {titleOf(uuid)}
              </Badge>
            </li>
          ))}
        </ol>
      ) : (
        <p className='text-muted-foreground text-xs'>No rubric: the task takes a raw score.</p>
      )}
      <p className='text-muted-foreground text-xs'>
        Set in the Grading panel on the Lesson Assessment Tasks step. The rubric field below only
        mirrors the first one, for screens that know a single rubric.
      </p>
    </div>
  );
}
