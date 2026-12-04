'use client';

import type { ChangeEvent } from 'react';
import { Label } from '@/components/ui/label';

export function ChildIdentityFields({
  id,
  gender,
  onGenderChange,
  error,
}: {
  id: string;
  gender?: string;
  onGenderChange?: (value: string) => void;
  error?: string;
}) {
  return (
    <div className='space-y-2'>
      <Label htmlFor={`${id}-gender`}>Child’s gender</Label>
      <select
        id={`${id}-gender`}
        name='gender'
        required
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-gender-error` : undefined}
        {...(onGenderChange
          ? {
              value: gender ?? '',
              onChange: (event: ChangeEvent<HTMLSelectElement>) =>
                onGenderChange(event.target.value),
            }
          : { defaultValue: gender ?? '' })}
        className='border-input bg-background h-10 w-full rounded-md border px-3 text-sm'
      >
        <option value='' disabled>
          Select gender
        </option>
        <option value='MALE'>Male</option>
        <option value='FEMALE'>Female</option>
        <option value='PREFER_NOT_TO_SAY'>Prefer not to say</option>
      </select>
      {error && (
        <p id={`${id}-gender-error`} role='alert' className='text-destructive text-sm'>
          {error}
        </p>
      )}
    </div>
  );
}
