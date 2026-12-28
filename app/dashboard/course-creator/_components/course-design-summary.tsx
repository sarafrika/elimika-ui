'use client';

import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { STALE_TIMES } from '@/lib/query-client';
import {
  getCourseLearningOutcomesOptions,
  getCourseLessonsOptions,
  listCourseTasksOptions,
} from '@/services/client/@tanstack/react-query.gen';

/**
 * The studio's "Assessment design summary" on Course details: how far the course's design has got.
 * The studio counts class sessions; Elimika plans by lesson, so lessons are counted instead.
 */
export function CourseDesignSummary({ courseUuid }: { courseUuid: string }) {
  const outcomes = useQuery({
    ...getCourseLearningOutcomesOptions({ path: { uuid: courseUuid } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
  });
  const tasks = useQuery({
    ...listCourseTasksOptions({ path: { courseUuid } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
  });
  const lessons = useQuery({
    ...getCourseLessonsOptions({ path: { courseUuid }, query: { pageable: { page: 0, size: 100 } } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
  });

  const registry = outcomes.data?.data;
  const figures: [number | undefined, string][] = [
    [registry?.outcomes?.length, 'Learning outcomes'],
    [registry?.competencies?.length, 'Competencies'],
    [tasks.data?.data?.length, 'Assessment tasks'],
    [lessons.data?.data?.content?.length, 'Lessons'],
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className='text-base'>Assessment design summary</CardTitle>
        <CardDescription>These counts update as you configure the course.</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className='grid grid-cols-2 gap-4 sm:grid-cols-4'>
          {figures.map(([value, label]) => (
            <div key={label}>
              <dt className='text-muted-foreground text-xs'>{label}</dt>
              <dd className='text-2xl font-semibold tabular-nums'>{value ?? '–'}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}
