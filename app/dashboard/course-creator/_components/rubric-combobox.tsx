'use client';

import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { EntityCombobox, type EntityOption } from '@/components/search/entity-combobox';
import { CommandGroup, CommandItem } from '@/components/ui/command';
import { STALE_TIMES } from '@/lib/query-client';
import { withQ } from '@/lib/search/params';
import { cn } from '@/lib/utils';
import type { AssessmentRubric } from '@/services/client';
import {
  getAssessmentRubricByUuidOptions,
  searchAssessmentRubricsOptions,
} from '@/services/client/@tanstack/react-query.gen';

const PAGE = { page: 0, size: 20 };
const NONE = '__none__';

function rubricOptions(rubrics: readonly AssessmentRubric[] | undefined): EntityOption[] {
  return (rubrics ?? []).flatMap(rubric =>
    rubric.uuid
      ? [
          {
            value: rubric.uuid,
            label: rubric.title,
            description: rubric.rubric_type || undefined,
          },
        ]
      : []
  );
}

/**
 * A rubric picker for course creators: their own rubrics searched through `q` on
 * `/rubrics/search`. Rubrics are private to their author, so nothing else is offered.
 * Nothing is loaded until the picker opens.
 */
export function RubricCombobox({
  creatorUuid,
  value,
  onChange,
  allowNone = true,
  noneLabel = 'None',
  placeholder = 'Select a rubric',
  disabled,
  className,
  'aria-label': ariaLabel = 'Rubric',
}: {
  creatorUuid: string | undefined;
  value: string | null | undefined;
  /** The rubric's uuid, or '' for "None". */
  onChange: (uuid: string) => void;
  allowNone?: boolean;
  noneLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
}) {
  // The selected rubric may be on another page of results.
  const selectedQuery = useQuery({
    ...getAssessmentRubricByUuidOptions({ path: { uuid: value ?? '' } }),
    enabled: Boolean(value),
    staleTime: STALE_TIMES.entity,
  });
  const selectedTitle = selectedQuery.data?.data?.title;

  // Builders open in a modal sheet; keep search and options within its focus boundary.
  return (
    <EntityCombobox
      value={value || ''}
      onChange={next => onChange(next === NONE ? '' : next)}
      queryOptions={q => ({
        ...searchAssessmentRubricsOptions({
          query: {
            searchParams: withQ({ course_creator_uuid_eq: creatorUuid ?? '' }, q),
            pageable: PAGE,
          },
        }),
        enabled: Boolean(creatorUuid),
      })}
      toOptions={data => rubricOptions(data.data?.content)}
      selectedLabel={selectedTitle ?? (selectedQuery.isError ? 'Rubric not shared' : 'Loading…')}
      placeholder={placeholder}
      searchPlaceholder='Search rubrics…'
      emptyText='No rubric matches'
      groupHeading='Your rubrics'
      disabled={disabled || !creatorUuid}
      portalled={false}
      className={className}
      aria-label={ariaLabel}
      extraGroups={({ q, select }) => (
        <>
          {allowNone ? (
            <CommandGroup>
              <CommandItem value={NONE} onSelect={() => select(NONE, undefined)}>
                <Check className={cn('size-4', value ? 'opacity-0' : 'opacity-100')} />
                <span className='text-muted-foreground'>{noneLabel}</span>
              </CommandItem>
            </CommandGroup>
          ) : null}
        </>
      )}
    />
  );
}
