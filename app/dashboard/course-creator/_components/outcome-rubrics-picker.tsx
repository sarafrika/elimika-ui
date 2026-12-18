'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronsUpDown, Eye, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty-state';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { getErrorMessage } from '@/lib/error-utils';
import { STALE_TIMES } from '@/lib/query-client';
import { getCourseLearningOutcomesOptions } from '@/services/client/@tanstack/react-query.gen';
import { outcomeRubricOptions } from '@/src/features/course-outcomes/outcome-text';

/** The course's master rubric: the rubrics its outcomes' competencies link. One request shared by every picker on the page. */
export function useOutcomeRubrics(courseUuid?: string) {
  const query = useQuery({
    ...getCourseLearningOutcomesOptions({ path: { uuid: courseUuid ?? '' } }),
    enabled: Boolean(courseUuid),
    staleTime: STALE_TIMES.entity,
  });
  const failed = query.isError || Boolean(query.data?.error) || query.data?.success === false;
  const options = useMemo(
    () => (failed ? [] : outcomeRubricOptions(query.data?.data ?? [])),
    [failed, query.data]
  );
  return { query, failed, options };
}

/**
 * Picks the rubrics an assessment component marks against, in marking order. The choices are the
 * course's master rubric, the rubrics linked under its outcomes' competencies; the API refuses any
 * other. A rubric attached
 * before that rule stays listed, flagged, until it is removed.
 */
export function OutcomeRubricsPicker({
  courseUuid,
  value,
  titles,
  label,
  emptyLabel = 'No rubric',
  disabled,
  onChange,
  onPreview,
}: {
  courseUuid?: string;
  value: readonly string[];
  titles?: ReadonlyMap<string, string>;
  label: string;
  emptyLabel?: string;
  disabled?: boolean;
  onChange: (rubricUuids: string[]) => void;
  onPreview?: (rubricUuid: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const { query, failed, options } = useOutcomeRubrics(courseUuid);
  const linked = new Set(options.map(option => option.uuid));
  const titleOf = (uuid: string) =>
    options.find(option => option.uuid === uuid)?.title ?? titles?.get(uuid) ?? 'Rubric';
  const toggle = (uuid: string) =>
    onChange(value.includes(uuid) ? value.filter(item => item !== uuid) : [...value, uuid]);

  return (
    <div className='min-w-0 space-y-2'>
      {value.length > 0 && (
        <ol className='flex flex-col gap-1'>
          {value.map((uuid, index) => (
            <li key={uuid} className='flex min-w-0 items-center gap-1'>
              <Badge variant='outline' className='min-w-0 gap-1'>
                <span className='text-muted-foreground'>{index + 1}.</span>
                <span className='truncate'>{titleOf(uuid)}</span>
              </Badge>
              {!query.isLoading && !failed && !linked.has(uuid) && (
                <Badge variant='outlineWarning' title='Not linked under any learning outcome competency'>
                  Not in the master rubric
                </Badge>
              )}
              {onPreview && (
                <Button
                  type='button'
                  variant='ghost'
                  size='icon'
                  className='size-7'
                  aria-label={`View ${titleOf(uuid)}`}
                  onClick={() => onPreview(uuid)}
                >
                  <Eye className='size-3.5' />
                </Button>
              )}
              <Button
                type='button'
                variant='ghost'
                size='icon'
                className='size-7'
                disabled={disabled}
                aria-label={`Remove ${titleOf(uuid)} from ${label}`}
                onClick={() => toggle(uuid)}
              >
                <X className='size-3.5' />
              </Button>
            </li>
          ))}
        </ol>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type='button'
            variant='outline'
            className='w-full justify-between font-normal'
            disabled={disabled || !courseUuid}
            aria-label={label}
          >
            <span className='truncate'>
              {value.length ? `${value.length} rubric${value.length === 1 ? '' : 's'}` : emptyLabel}
            </span>
            <ChevronsUpDown className='size-4 shrink-0' />
          </Button>
        </PopoverTrigger>
        <PopoverContent align='start' className='w-80 max-w-[calc(100vw-2rem)] p-3'>
          {query.isLoading ? (
            <Skeleton className='h-24 w-full' />
          ) : failed ? (
            <EmptyState
              variant='compact'
              title='Could not load the outcome rubrics'
              description={getErrorMessage(query.error ?? query.data, 'Try again in a moment.')}
              action={
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  onClick={() => void query.refetch()}
                >
                  Retry
                </Button>
              }
            />
          ) : options.length === 0 ? (
            <EmptyState
              variant='compact'
              title='No master rubric yet'
              description='On the course details step, add competencies under the learning outcomes and link rubrics to them.'
            />
          ) : (
            <ul className='max-h-64 space-y-1 overflow-y-auto'>
              {options.map(option => (
                <li key={option.uuid}>
                  <label className='hover:bg-muted flex cursor-pointer items-start gap-2 rounded-md p-2'>
                    <Checkbox
                      checked={value.includes(option.uuid)}
                      disabled={disabled}
                      onCheckedChange={() => toggle(option.uuid)}
                      className='mt-0.5'
                    />
                    <span className='min-w-0'>
                      <span className='block text-sm'>{option.title}</span>
                      {option.competencies.length > 0 && (
                        <span className='text-muted-foreground block text-xs'>
                          {option.competencies.join(', ')}
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}
