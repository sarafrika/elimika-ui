'use client';

import { useMutation } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { EntityCombobox, type EntityOption } from '@/components/search/entity-combobox';
import { CommandGroup, CommandItem } from '@/components/ui/command';
import Spinner from '@/components/ui/spinner';
import { getErrorMessage } from '@/lib/error-utils';
import {
  listTaxonomySkillsOptions,
  proposeSkillMutation,
} from '@/services/client/@tanstack/react-query.gen';
import type { ListTaxonomySkillsResponse, Skill } from '@/services/client/types.gen';

export type PickedSkill = { uuid: string; name: string; slug?: string };

function toOption(skill: Skill): EntityOption | null {
  if (!skill.uuid || !skill.name) return null;
  return {
    value: skill.uuid,
    label: skill.name,
    description: skill.aliases?.length ? `Also: ${skill.aliases.join(', ')}` : undefined,
  };
}

/**
 * Picks one skill from the taxonomy (`GET /api/v1/skills?q=&limit=`, active skills
 * only). Skills already chosen are shown disabled so the same skill is not added twice.
 * With `allowCreate`, a name the taxonomy lacks can be added from the picker
 * (`POST /api/v1/skills`; an existing skill with that name or alias is reused).
 * The picker resets after each pick; the caller keeps the list.
 */
export function SkillPicker({
  onPick,
  excludeUuids = [],
  disabled,
  allowCreate = false,
  placeholder = 'Add a skill…',
  'aria-label': ariaLabel = 'Add a skill',
}: {
  onPick: (skill: PickedSkill) => void;
  excludeUuids?: readonly string[];
  disabled?: boolean;
  allowCreate?: boolean;
  placeholder?: string;
  'aria-label'?: string;
}) {
  const propose = useMutation(proposeSkillMutation());

  const create = async (name: string, select: (value: string, option?: EntityOption) => void) => {
    try {
      const response = await propose.mutateAsync({ body: { name } });
      const uuid = response.data?.uuid;
      if (response.error || response.success === false || !uuid) {
        throw new Error(getErrorMessage(response, 'Could not add the competency.'));
      }
      select(uuid, { value: uuid, label: response.data?.name ?? name });
    } catch (failure) {
      toast.error(getErrorMessage(failure, 'Could not add the competency.'));
    }
  };

  return (
    <EntityCombobox
      value=''
      onChange={(value, option) => {
        if (!value || !option) return;
        onPick({ uuid: value, name: option.label });
      }}
      queryOptions={q => listTaxonomySkillsOptions({ query: { ...(q ? { q } : {}), limit: 20 } })}
      toOptions={(data: ListTaxonomySkillsResponse) =>
        (data.error || data.success === false ? [] : (data.data ?? []))
          .map(toOption)
          .filter((option): option is EntityOption => option !== null)
          .map(option =>
            excludeUuids.includes(option.value) ? { ...option, disabled: true } : option
          )
      }
      placeholder={placeholder}
      searchPlaceholder={allowCreate ? 'Search or type a new name…' : 'Search skills…'}
      emptyText={allowCreate ? 'No match yet. Add it below.' : 'No skills match'}
      disabled={disabled}
      aria-label={ariaLabel}
      extraGroups={
        allowCreate
          ? ({ q, select }) => {
              const name = q?.trim();
              if (!name) return null;
              return (
                <CommandGroup>
                  <CommandItem
                    value={`create:${name}`}
                    disabled={propose.isPending}
                    onSelect={() => void create(name, select)}
                  >
                    {propose.isPending ? <Spinner /> : <Plus className='size-4' />}
                    <span>
                      Add <span className='font-medium'>“{name}”</span> as a competency
                    </span>
                  </CommandItem>
                </CommandGroup>
              );
            }
          : undefined
      }
    />
  );
}
