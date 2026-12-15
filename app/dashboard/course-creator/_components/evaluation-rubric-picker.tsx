'use client';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SearchInput } from '@/components/search/search-input';
import { useSearchErrors, useSearchQuery } from '@/hooks/use-search-query';
import { withQ } from '@/lib/search/params';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import Spinner from '@/components/ui/spinner';
import { STALE_TIMES } from '@/lib/query-client';
import { searchAssessmentRubricsOptions } from '@/services/client/@tanstack/react-query.gen';
import type { AssessmentRubric } from '@/services/client/types.gen';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Check, ChevronsUpDown, Eye } from 'lucide-react';
import { useState } from 'react';
import { nextEvaluationPage } from './course-evaluation-utils';

export type SavedEvaluationRubric = AssessmentRubric & { uuid: string };

/** A fixed list to pick from instead of the creator's whole rubric library. */
export type RubricChoice = { uuid: string; title: string; competencies?: string[] };

type Props = {
  creatorUuid?: string;
  choices?: readonly RubricChoice[];
  value?: string | null;
  title?: string;
  label: string;
  emptyLabel?: string;
  disabled?: boolean;
  saving?: boolean;
  onChange: (rubric: SavedEvaluationRubric | null) => void;
  onPreview: (rubricUuid: string) => void;
};

export function EvaluationRubricPicker({
  creatorUuid,
  choices,
  value,
  title,
  label,
  emptyLabel = 'Select rubric',
  disabled,
  saving,
  onChange,
  onPreview,
}: Props) {
  const [open, setOpen] = useState(false);
  return (
    <div className='flex min-w-0 items-center gap-1'>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type='button'
            variant='outline'
            className='min-w-0 flex-1 justify-between font-normal'
            disabled={disabled || (!choices && !creatorUuid)}
            aria-label={label}
          >
            <span className='truncate'>{value ? title || 'Selected rubric' : emptyLabel}</span>
            {saving ? <Spinner /> : <ChevronsUpDown className='size-4 shrink-0' />}
          </Button>
        </PopoverTrigger>
        <PopoverContent align='start' className='w-80 max-w-[calc(100vw-2rem)] p-3'>
          {open && choices && (
            <FixedRubricChoices
              choices={choices}
              value={value}
              onSelect={choice => {
                onChange(choice ? ({ uuid: choice.uuid, title: choice.title } as SavedEvaluationRubric) : null);
                setOpen(false);
              }}
            />
          )}
          {open && !choices && creatorUuid && (
            <RubricChoices
              creatorUuid={creatorUuid}
              value={value}
              label={label}
              onSelect={rubric => {
                onChange(rubric);
                setOpen(false);
              }}
            />
          )}
        </PopoverContent>
      </Popover>
      {value && (
        <Button
          type='button'
          variant='ghost'
          size='icon'
          aria-label={`View ${label}`}
          onClick={() => onPreview(value)}
        >
          <Eye className='size-4' />
        </Button>
      )}
    </div>
  );
}

function FixedRubricChoices({
  choices,
  value,
  onSelect,
}: {
  choices: readonly RubricChoice[];
  value?: string | null;
  onSelect: (choice: RubricChoice | null) => void;
}) {
  return (
    <div className='space-y-2'>
      <Button
        type='button'
        variant='ghost'
        className='w-full justify-start'
        onClick={() => onSelect(null)}
      >
        No rubric / use fallback
      </Button>
      {choices.length === 0 ? (
        <p className='text-muted-foreground px-2 py-4 text-sm'>
          No rubrics are linked to the course’s learning outcomes yet.
        </p>
      ) : (
        <div className='max-h-64 overflow-y-auto'>
          {choices.map(choice => (
            <Button
              key={choice.uuid}
              type='button'
              variant='ghost'
              className='h-auto w-full justify-between py-2 text-left font-normal'
              onClick={() => onSelect(choice)}
            >
              <span className='min-w-0'>
                <span className='block whitespace-normal'>{choice.title}</span>
                {choice.competencies?.length ? (
                  <span className='text-muted-foreground block text-xs'>
                    {choice.competencies.join(', ')}
                  </span>
                ) : null}
              </span>
              {value === choice.uuid && <Check className='size-4 shrink-0' />}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

export function RubricChoices({
  creatorUuid,
  value,
  selectedUuids,
  label,
  allowNone = true,
  onSelect,
}: {
  creatorUuid: string;
  value?: string | null;
  selectedUuids?: readonly string[];
  label: string;
  allowNone?: boolean;
  onSelect: (rubric: SavedEvaluationRubric | null) => void;
}) {
  const search = useSearchQuery();
  const [page, setPage] = useState(0);
  // Free text goes through `q` (the search index); `title_like` is gone and answers 400.
  const query = useQuery({
    ...searchAssessmentRubricsOptions({
      query: {
        searchParams: withQ({ course_creator_uuid_eq: creatorUuid }, search.q),
        pageable: { page, size: 20 },
      },
    }),
    enabled: Boolean(creatorUuid),
    staleTime: STALE_TIMES.entity,
    placeholderData: keepPreviousData,
  });
  useSearchErrors(search.q, query.error);
  const failed = query.isError || Boolean(query.data?.error) || query.data?.success === false;
  const rubrics = failed
    ? []
    : (query.data?.data?.content ?? []).filter((rubric): rubric is SavedEvaluationRubric =>
        Boolean(rubric.uuid)
      );
  const hasNext = nextEvaluationPage(query.data?.data?.metadata, page) !== undefined;

  return (
    <div className='space-y-2'>
      <SearchInput
        value={search.input}
        onValueChange={value => {
          search.setInput(value);
          setPage(0);
        }}
        isPending={search.isPending}
        hint={
          search.searchUnavailable
            ? 'Search is temporarily unavailable. Showing all your rubrics.'
            : search.tooShort
              ? 'Type at least 2 characters'
              : undefined
        }
        aria-label={`Search rubrics for ${label}`}
        placeholder='Search rubrics…'
      />
      {allowNone && (
        <Button
          type='button'
          variant='ghost'
          className='w-full justify-start'
          onClick={() => onSelect(null)}
        >
          No rubric / use fallback
        </Button>
      )}
      {query.isLoading ? (
        <Skeleton className='h-24 w-full' />
      ) : failed ? (
        <EmptyState
          variant='compact'
          title='Could not load rubrics'
          action={
            <Button type='button' variant='outline' size='sm' onClick={() => void query.refetch()}>
              Retry
            </Button>
          }
        />
      ) : rubrics.length === 0 ? (
        <p className='text-muted-foreground px-2 py-4 text-sm'>No matching rubrics.</p>
      ) : (
        <div className='max-h-64 overflow-y-auto'>
          {rubrics.map(rubric => (
            <Button
              key={rubric.uuid}
              type='button'
              variant='ghost'
              className='h-auto w-full justify-between py-2 text-left font-normal'
              onClick={() => onSelect(rubric)}
            >
              <span className='min-w-0'>
                <span className='block whitespace-normal'>{rubric.title}</span>
                <span className='text-muted-foreground block text-xs'>{rubric.rubric_type}</span>
              </span>
              {(value === rubric.uuid || selectedUuids?.includes(rubric.uuid)) && (
                <Check className='size-4 shrink-0' />
              )}
            </Button>
          ))}
        </div>
      )}
      {(page > 0 || hasNext) && (
        <div className='flex items-center justify-between border-t pt-2'>
          <Button
            type='button'
            variant='outline'
            size='sm'
            disabled={page === 0 || query.isFetching}
            onClick={() => setPage(previous => previous - 1)}
          >
            Previous
          </Button>
          <span className='text-muted-foreground text-xs'>Page {page + 1}</span>
          <Button
            type='button'
            variant='outline'
            size='sm'
            disabled={!hasNext || query.isFetching}
            onClick={() => setPage(previous => previous + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
