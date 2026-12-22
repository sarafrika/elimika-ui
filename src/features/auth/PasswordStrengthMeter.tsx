'use client';

import { passwordStrength } from './password-strength';

export function PasswordStrengthMeter({ password, id }: { password: string; id: string }) {
  const strong = passwordStrength(password) === 'strong';
  return (
    <div id={id} aria-live='polite' className='space-y-1.5'>
      <div
        className='bg-muted h-1.5 overflow-hidden rounded-full'
        role='meter'
        aria-label='Password strength'
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={strong ? 1 : 0}
        aria-valuetext={strong ? 'Strong' : 'Weak'}
      >
        <div
          className={strong ? 'bg-success h-full w-full' : 'bg-destructive h-full w-1/5'}
        />
      </div>
      <p className={strong ? 'text-success text-xs' : 'text-destructive text-xs'}>
        {strong
          ? 'Strong password'
          : 'Weak password. Use 12+ characters with upper and lower case letters, a number, and a symbol.'}
      </p>
    </div>
  );
}
