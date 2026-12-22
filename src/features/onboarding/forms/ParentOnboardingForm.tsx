'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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
import { dayjs, localDate } from '@/lib/date';
import { getErrorMessage, getFieldErrorMessage } from '@/lib/error-utils';
import {
  addChildMutation,
  getCurrentAccountStatusOptions,
  getCurrentAccountStatusQueryKey,
  getMyStudentsQueryKey,
} from '@/services/client/@tanstack/react-query.gen';
import { useRefreshSessionIdentity } from '@/src/features/auth/use-refresh-session-identity';
import { ChildIdentityFields } from '@/src/features/guardians/ChildIdentityFields';
import { readAddedChild } from '@/src/features/guardians/child-response';
import { childDateOfBirthError, childSchema } from '@/src/features/guardians/validation';
import { routeAfterDomainOnboarding } from '@/src/features/onboarding/lib/after-domain-onboarding';
import { useUserProfile } from '@/src/features/profile/context/profile-context';

export function ParentOnboardingForm({
  context = 'onboarding',
}: {
  context?: 'onboarding' | 'dashboard';
}) {
  const user = useUserProfile();
  const router = useRouter();
  const queryClient = useQueryClient();
  const refreshIdentity = useRefreshSessionIdentity();
  const inDashboard = context === 'dashboard';
  const returnPath = inDashboard ? '/dashboard/parent/add-child' : '/onboarding/parent';
  const [successMessage, setSuccessMessage] = useState('');
  const [error, setError] = useState('');
  const [genderError, setGenderError] = useState('');
  const [dobError, setDobError] = useState('');
  const [duplicate, setDuplicate] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [consentChecked, setConsentChecked] = useState(false);
  const [childToAdd, setChildToAdd] = useState<ReturnType<typeof childSchema.parse> | null>(null);
  const [fields, setFields] = useState({
    first_name: '',
    middle_name: '',
    last_name: '',
    dob: '',
    gender: '',
    relationship_type: 'PARENT',
  });
  const add = useMutation({
    ...addChildMutation(),
    retry: false,
    onSuccess: async response => {
      const { message } = readAddedChild(response);
      setError('');
      setSuccessMessage(message);
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: getCurrentAccountStatusQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getMyStudentsQueryKey() }),
        user?.invalidateQuery?.(),
      ]);
      if (inDashboard) {
        toast.success(message);
        await refreshIdentity();
        router.replace('/dashboard/parent/overview');
      } else {
        let parentApproved = false;
        try {
          const accountStatus = await queryClient.fetchQuery(getCurrentAccountStatusOptions());
          const status = accountStatus.data;
          parentApproved =
            status?.approved_domains?.some(domain => domain === 'parent') ||
            status?.domain_applications?.some(
              application => application.domain === 'parent' && application.status === 'APPROVED'
            ) ||
            false;
        } catch {
          // The awaiting-approval route can retry if status is temporarily unavailable.
        }
        if (parentApproved) {
          toast.success('Your parent profile is approved. Welcome to your dashboard.');
          router.replace('/dashboard/parent/overview');
          await refreshIdentity();
          return;
        }
        toast.success(message);
        await routeAfterDomainOnboarding(
          'parent',
          'Parent / Guardian',
          path => router.replace(path),
          queryClient,
          false
        );
      }
    },
    onError: failure => {
      const status = httpStatusOf(failure);
      setDuplicate(status === 409);
      setGenderError(getFieldErrorMessage(failure, 'gender') ?? '');
      setError(
        status === 409
          ? 'You have already added a child with this name and date of birth. Open Family Hub to view them.'
          : status === 401
            ? 'Your session has expired. Sign in again to add your child.'
            : getErrorMessage(
                failure,
                'Unable to add your child. Review their details and try again.'
              )
      );
      if (status === 401) void signIn('keycloak', { redirectTo: returnPath });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (add.isPending || duplicate) return;
    setError('');
    setGenderError('');
    setDobError('');
    const parsed = childSchema.safeParse(fields);
    if (!parsed.success) {
      setGenderError(parsed.error.issues.find(issue => issue.path[0] === 'gender')?.message ?? '');
      setDobError(childDateOfBirthError(fields.dob));
      setError(
        parsed.error.issues
          .filter(issue => issue.path[0] !== 'gender' && issue.path[0] !== 'dob')
          .map(issue => issue.message)
          .join('\n')
      );
      return;
    }
    setChildToAdd(parsed.data);
    setConsentChecked(false);
    setConsentOpen(true);
  }

  function confirmAddChild() {
    if (!childToAdd || !consentChecked || add.isPending) return;
    setConsentOpen(false);
    add.mutate({
      body: {
        ...childToAdd,
        middle_name: childToAdd.middle_name || undefined,
        dob: localDate(childToAdd.dob),
      },
    });
  }

  const fiveYearsAgo = new Date();
  fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5);
  const eighteenYearsAgo = new Date();
  eighteenYearsAgo.setFullYear(eighteenYearsAgo.getFullYear() - 18);
  eighteenYearsAgo.setDate(eighteenYearsAgo.getDate() + 1);
  const minimumDob = dayjs(eighteenYearsAgo).format('YYYY-MM-DD');
  const maximumDob = dayjs(fiveYearsAgo).format('YYYY-MM-DD');

  if (successMessage)
    return (
      <Card className='mx-auto max-w-xl gap-5 p-8 text-center' role='status'>
        <CheckCircle2 className='text-success mx-auto size-12' aria-hidden />
        <h1 className='text-3xl font-bold'>{successMessage}</h1>
        <p className='text-muted-foreground flex items-center justify-center gap-2'>
          <Spinner aria-hidden />
          {inDashboard ? 'Returning to Family Hub…' : 'Opening application status…'}
        </p>
      </Card>
    );

  return (
    <div className='mx-auto w-full max-w-xl'>
      <Button asChild variant='ghost' className='mb-6'>
        <Link href={inDashboard ? '/dashboard/parent/overview' : '/onboarding'}>
          {inDashboard ? 'Back to Family Hub' : 'Back to profiles'}
        </Link>
      </Button>
      <Card className='gap-5 rounded-3xl p-6 sm:p-8'>
        <div>
          <h1 className='text-3xl font-bold'>Add your child</h1>
          <p className='text-muted-foreground mt-2'>
            Your parent profile is created when you link your first child. Create a learner profile
            for a child aged 5–17. Their learning will be linked to your account. Setting up a
            child&apos;s sign-in is optional and can be done later from Family Hub.
          </p>
        </div>
        <form onSubmit={submit} className='space-y-5'>
          <fieldset disabled={add.isPending} className='space-y-4'>
            {(
              [
                ['first_name', 'First name', 'text'],
                ['middle_name', 'Middle name (optional)', 'text'],
                ['last_name', 'Last name', 'text'],
                ['dob', 'Date of birth', 'date'],
              ] as const
            ).map(([key, label, type]) => (
              <div key={key} className='space-y-2'>
                <Label htmlFor={`child-${key}`}>{label}</Label>
                <Input
                  id={`child-${key}`}
                  type={type}
                  value={fields[key]}
                  min={key === 'dob' ? minimumDob : undefined}
                  max={key === 'dob' ? maximumDob : undefined}
                  aria-invalid={key === 'dob' ? Boolean(dobError) : undefined}
                  aria-describedby={key === 'dob' ? 'child-dob-error' : undefined}
                  required={key !== 'middle_name'}
                  onChange={event => {
                    setFields(previous => ({ ...previous, [key]: event.target.value }));
                    setError('');
                    setDuplicate(false);
                    if (key === 'dob') setDobError(childDateOfBirthError(event.target.value));
                  }}
                />
                {key === 'dob' && dobError ? (
                  <p id='child-dob-error' role='alert' className='text-destructive text-sm'>
                    {dobError}
                  </p>
                ) : null}
              </div>
            ))}
            <ChildIdentityFields
              id='new-child'
              gender={fields.gender}
              error={genderError}
              onGenderChange={gender => {
                setFields(previous => ({ ...previous, gender }));
                setGenderError('');
                setError('');
              }}
            />
            <div className='space-y-2'>
              <Label htmlFor='child-relationship'>Relationship</Label>
              <select
                id='child-relationship'
                value={fields.relationship_type}
                onChange={event => {
                  setFields(previous => ({ ...previous, relationship_type: event.target.value }));
                  setError('');
                }}
                className='border-input bg-background h-10 w-full rounded-md border px-3 text-sm'
              >
                <option value='PARENT'>Parent</option>
                <option value='GUARDIAN'>Guardian</option>
              </select>
            </div>
          </fieldset>
          {error && (
            <p role='alert' className='text-destructive text-sm whitespace-pre-line'>
              {error}
            </p>
          )}
          {duplicate && (
            <Button asChild variant='outline'>
              <Link href='/dashboard/parent/overview'>Open Family Hub</Link>
            </Button>
          )}
          <Button
            type='submit'
            className='w-full'
            disabled={add.isPending || !user?.uuid || duplicate}
          >
            {add.isPending && <Spinner className='size-4' />}
            {add.isPending ? 'Adding child…' : 'Add child to my family'}
          </Button>
        </form>
      </Card>
      <Dialog open={consentOpen} onOpenChange={open => !add.isPending && setConsentOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm your guardian access</DialogTitle>
            <DialogDescription>
              By adding this child, you will be linked as their parent or guardian with full access
              to their account, including academic information and billing activity. You are
              responsible for managing this access. Contact support if the guardian link needs to
              be changed.
            </DialogDescription>
          </DialogHeader>
          <label className='flex items-start gap-3 text-sm leading-6'>
            <Checkbox
              checked={consentChecked}
              onCheckedChange={checked => setConsentChecked(checked === true)}
              aria-label='I confirm that I am the child’s parent or guardian and consent to full account access'
            />
            <span>
              I confirm that I am this child’s parent or guardian and consent to being linked with
              full academic and billing access.
            </span>
          </label>
          <DialogFooter>
            <Button type='button' variant='outline' onClick={() => setConsentOpen(false)}>
              Go back
            </Button>
            <Button
              type='button'
              disabled={!consentChecked || add.isPending}
              onClick={confirmAddChild}
            >
              {add.isPending ? <Spinner className='size-4' /> : null}
              Confirm and add child
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
