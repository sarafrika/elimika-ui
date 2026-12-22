import { z } from 'zod';
import { passwordStrength, WEAK_PASSWORD_MESSAGE } from '@/src/features/auth/password-strength';

export function ageOnDate(dob: string, today = new Date()): number {
  const [year = Number.NaN, month = Number.NaN, day = Number.NaN] = dob.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(dob) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  )
    return Number.NaN;
  return (
    today.getFullYear() -
    year -
    (today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day)
      ? 1
      : 0)
  );
}

export function childDateOfBirthError(dob: string, today = new Date()): string {
  const age = ageOnDate(dob, today);
  if (!dob) return 'Enter your child’s date of birth.';
  if (!Number.isFinite(age)) return 'Enter a valid date of birth.';
  if (age < 0) return 'Date of birth cannot be in the future.';
  if (age < 5) return 'Your child must be at least 5 years old.';
  if (age >= 18) return 'Your child must be under 18 years old.';
  return '';
}

const name = z.string().trim().min(1, 'Enter a name.');
export const childIdentitySchema = z.object({
  gender: z.enum(['MALE', 'FEMALE'], {
    errorMap: () => ({ message: 'Select your child’s gender.' }),
  }),
});

export const childSchema = childIdentitySchema.extend({
  first_name: name,
  middle_name: z.string().trim().optional(),
  last_name: name,
  dob: z.string().refine(value => !childDateOfBirthError(value), {
    message: 'Enter a date of birth for a child aged 5 to 17.',
  }),
  relationship_type: z.enum(['PARENT', 'GUARDIAN']),
});

export const guardianRegistrationSchema = z.object({
  first_name: name,
  last_name: name,
  email: z.string().trim().email('Enter the email address that received the invitation.'),
  password: z
    .string()
    .max(128, 'Use no more than 128 characters.')
    .refine(value => passwordStrength(value) === 'strong', WEAK_PASSWORD_MESSAGE),
  dob: z
    .string()
    .refine(
      value => ageOnDate(value) >= 18,
      'You must be at least 18 years old to register as a guardian.'
    ),
  gender: z.enum(['MALE', 'FEMALE', 'PREFER_NOT_TO_SAY']).optional(),
  terms_accepted: z.boolean().refine(value => value, 'Accept the terms to continue.'),
});
