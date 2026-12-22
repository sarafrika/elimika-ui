'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { signIn } from 'next-auth/react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import Spinner from '@/components/ui/spinner';
import { httpStatusOf } from '@/lib/api-errors';
import { getErrorMessage } from '@/lib/error-utils';
import { PasswordStrengthMeter } from '@/src/features/auth/PasswordStrengthMeter';
import { passwordStrength } from '@/src/features/auth/password-strength';
import { getMyStudentsQueryKey } from '@/services/client/@tanstack/react-query.gen';
import { resendChildEmailConfirmation, setUpChildSignIn } from '@/services/client/sdk.gen';
import type { GuardianLinkedStudent } from '@/services/guardian';
import { getChildSignInConflictMessage, resetChildSignInPassword } from '@/services/guardian/child-sign-in';

type Action = 'setup' | 'change' | 'reset' | 'resend';

export function ChildSignInCard({
  student,
  compact = false,
}: {
  student: GuardianLinkedStudent;
  compact?: boolean;
}) {
  const fieldId = useId();
  const Container = compact ? 'div' : Card;
  const Content = compact ? 'div' : CardContent;
  const queryClient = useQueryClient();
  const [action, setAction] = useState<Action | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [accessDenied, setAccessDenied] = useState(false);
  const [setupConsent, setSetupConsent] = useState(false);
  const [passwordValue, setPasswordValue] = useState('');
  const submitting = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const status = student.sign_in_status;
  const relationship = student.relationship_type ?? student.relationship;
  const canManage =
    !accessDenied &&
    student.status === 'ACTIVE' &&
    student.share_scope === 'FULL' &&
    (relationship === 'PARENT' || relationship === 'GUARDIAN');
  const pending = status === 'PENDING_EMAIL_CONFIRMATION';
  const refresh = () => queryClient.invalidateQueries({ queryKey: getMyStudentsQueryKey() });

  // Credentials live only in the form and this request, never in mutation variables/cache.
  const mutation = useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: async () => {
      if (!canManage || !student.student_uuid || !action)
        throw new Error('You cannot manage sign-in for this child.');
      const passwordInput = formRef.current?.elements.namedItem('password');
      const emailInput = formRef.current?.elements.namedItem('email');
      const password = passwordInput instanceof HTMLInputElement ? passwordInput.value : '';
      const email = emailInput instanceof HTMLInputElement ? emailInput.value.trim() : '';
      if (action !== 'resend' && passwordStrength(password) !== 'strong')
        throw new Error('Use 12+ characters with upper and lower case letters, a number, and a symbol.');
      if (
        (action === 'setup' || action === 'change') &&
        !z.string().email().safeParse(email).success
      ) {
        throw new Error('Enter a valid email address for your child.');
      }
      if (action === 'reset') return resetChildSignInPassword(student.student_uuid, password);
      const response =
        action === 'resend'
          ? await resendChildEmailConfirmation({ path: { studentUuid: student.student_uuid } })
          : await setUpChildSignIn({
              path: { studentUuid: student.student_uuid },
              body: { email, password },
            });
      if (response.error) throw response.error;
      return response.data;
    },
    onSuccess: async response => {
      const message =
        action === 'reset'
          ? `Password reset. Share the new password directly with your child. No email was sent. ${response?.status === 'PENDING_EMAIL_CONFIRMATION' || (!response?.status && pending) ? 'They must still confirm their email before signing in.' : 'They must sign in again with the new password.'}`
          : `A confirmation link was ${action === 'resend' ? 'resent' : 'sent'} to ${response?.email ?? student.sign_in_email ?? 'your child’s email'}. Your child cannot sign in until they confirm their email.`;
      formRef.current?.reset();
      setAction(null);
      setNotice(message);
      toast.success(action === 'reset' ? 'Password reset' : 'Confirmation email sent');
      await refresh();
    },
    onError: failure => {
      const httpStatus = httpStatusOf(failure);
      setError(
        httpStatus === 403
          ? 'Access denied. Only an active parent or guardian with full access can manage this child’s parent-created sign-in.'
          : httpStatus === 409
            ? getChildSignInConflictMessage(failure)
            : httpStatus === 401
              ? 'Your session has expired. Sign in again to continue.'
              : getErrorMessage(failure, 'Unable to update sign-in. Please try again.')
      );
      if (httpStatus === 403) setAccessDenied(true);
      if (httpStatus === 403 || httpStatus === 409) void refresh();
      if (httpStatus === 401) void signIn('keycloak', { redirectTo: '/dashboard/parent/overview' });
    },
    onSettled: () => {
      const passwordInput = formRef.current?.elements.namedItem('password');
      if (passwordInput instanceof HTMLInputElement) passwordInput.value = '';
      submitting.current = false;
    },
  });

  function open(next: Action) {
    setError('');
    setNotice('');
    setSetupConsent(false);
    setPasswordValue('');
    setAction(next);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || mutation.isPending) return;
    submitting.current = true;
    setError('');
    if (action === 'setup' && !setupConsent) {
      submitting.current = false;
      setError('Confirm that you agree to manage your child’s account with full access.');
      return;
    }
    mutation.mutate();
  }

  if (!status) return null;

  return (
    <Container>
      {!compact && (
        <CardHeader>
          <CardTitle>Child sign-in</CardTitle>
        </CardHeader>
      )}
      <Content className='space-y-4'>
        {!compact && (
          <p className='text-muted-foreground text-sm'>
            {status === 'NONE'
              ? 'Sign-in has not been set up. Add an email and password to this existing learner account so your child can access their classes and assignments.'
              : pending
                ? 'Waiting for confirmation. Your child must follow the link in their inbox before they can sign in.'
                : 'Your child can sign in to their own student account.'}
          </p>
        )}
        {!compact && student.sign_in_email && (
          <p className='text-sm break-all'>{student.sign_in_email}</p>
        )}
        {notice && (
          <p role='status' className='text-sm'>
            {notice}
          </p>
        )}
        {canManage && (
          <div className='flex flex-wrap gap-2'>
            {status === 'NONE' && (
              <Button disabled={mutation.isPending} onClick={() => open('setup')}>
                Set up sign-in
              </Button>
            )}
            {pending && (
              <>
                <Button
                  variant='outline'
                  disabled={mutation.isPending}
                  onClick={() => open('resend')}
                >
                  Resend link
                </Button>
                <Button
                  variant='outline'
                  disabled={mutation.isPending}
                  onClick={() => open('change')}
                >
                  Change email
                </Button>
              </>
            )}
            {status !== 'NONE' && (
              <Button variant='outline' disabled={mutation.isPending} onClick={() => open('reset')}>
                Reset password
              </Button>
            )}
          </div>
        )}
        <Dialog
          open={action !== null}
          onOpenChange={isOpen => {
            if (!isOpen && !mutation.isPending) {
              formRef.current?.reset();
              setAction(null);
              setError('');
            }
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {action === 'reset'
                  ? 'Reset child’s password'
                  : action === 'change'
                    ? 'Change child’s sign-in email'
                    : action === 'resend'
                      ? 'Resend confirmation link'
                      : 'Set up child sign-in'}
              </DialogTitle>
              <DialogDescription>
                {action === 'reset'
                  ? 'Only parent-created sign-ins can be reset. Share the new password directly with your child; no email is sent. This signs them out of their sessions. If their email is unconfirmed, they must still confirm it.'
                  : action === 'change'
                    ? 'Replace the pending sign-in email and password on this learner account. The previous unconfirmed sign-in will be removed and a new confirmation link sent.'
                    : 'A confirmation link will be sent to your child’s email. They can sign in only after following that link.'}
              </DialogDescription>
            </DialogHeader>
            <form ref={formRef} onSubmit={submit} className='space-y-4'>
              <fieldset disabled={mutation.isPending || !canManage} className='space-y-4'>
                {(action === 'setup' || action === 'change') && (
                  <div className='space-y-2'>
                    <Label htmlFor={`${fieldId}-email`}>Child’s email</Label>
                    <Input
                      id={`${fieldId}-email`}
                      name='email'
                      type='email'
                      required
                      autoComplete='off'
                      defaultValue={action === 'change' ? (student.sign_in_email ?? '') : ''}
                    />
                  </div>
                )}
                {action !== 'resend' && (
                  <div className='space-y-2'>
                    <Label htmlFor={`${fieldId}-password`}>New password</Label>
                    <Input
                      id={`${fieldId}-password`}
                      name='password'
                      type='password'
                      minLength={12}
                      required
                      autoComplete='new-password'
                      aria-describedby={`${fieldId}-password-help`}
                      onChange={event => setPasswordValue(event.target.value)}
                    />
                    <PasswordStrengthMeter password={passwordValue} id={`${fieldId}-password-help`} />
                  </div>
                )}
                {action === 'setup' && (
                  <label className='flex items-start gap-3 text-sm leading-6'>
                    <Checkbox
                      checked={setupConsent}
                      onCheckedChange={checked => setSetupConsent(checked === true)}
                      aria-label='I agree that I am setting up this child’s sign-in and will retain full academic and billing access'
                    />
                    <span>
                      I agree to set up this child’s sign-in and understand that I retain full
                      access to their account, including academic information and billing activity.
                    </span>
                  </label>
                )}
              </fieldset>
              {error && (
                <p role='alert' className='text-destructive text-sm whitespace-pre-line'>
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button
                  type='button'
                  variant='outline'
                  disabled={mutation.isPending}
                  onClick={() => {
                    formRef.current?.reset();
                    setAction(null);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type='submit'
                  disabled={mutation.isPending || !canManage || (action === 'setup' && !setupConsent) || (action !== 'resend' && passwordStrength(passwordValue) !== 'strong')}
                >
                  {mutation.isPending && <Spinner />}
                  {mutation.isPending
                    ? 'Processing…'
                    : action === 'reset'
                      ? 'Reset password'
                      : action === 'resend'
                        ? 'Resend link'
                        : action === 'change'
                          ? 'Replace sign-in'
                          : 'Send confirmation link'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </Content>
    </Container>
  );
}
