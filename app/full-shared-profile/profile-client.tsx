'use client';

import { OrganisationProfile } from '@/components/organisation-profile/OrganisationProfile';
import { OrganisationProfileSkeleton } from '@/components/organisation-profile/OrganisationProfileSkeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import Spinner from '@/components/ui/spinner';
import { LogIn } from 'lucide-react';
import { signIn, useSession } from 'next-auth/react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';

function ProfileSignInPrompt() {
  const [isSigningIn, setIsSigningIn] = useState(false);

  async function handleSignIn() {
    setIsSigningIn(true);
    try {
      await signIn('keycloak', { redirectTo: window.location.href });
    } catch {
      toast.error('Unable to open sign in. Please try again.');
    } finally {
      setIsSigningIn(false);
    }
  }

  return (
    <EmptyState
      icon={LogIn}
      title='Sign in to view this organisation profile'
      description='Sign in or register for an Elimika account to view the full profile.'
      className='my-12'
      action={
        <div className='flex flex-col gap-2 sm:flex-row'>
          <Button onClick={handleSignIn} disabled={isSigningIn}>
            {isSigningIn && <Spinner />}
            Sign in
          </Button>
          <Button variant='outline' asChild>
            <Link href='/auth/create-account'>Register</Link>
          </Button>
        </div>
      }
    />
  );
}

export function FullSharedProfile({ organisationUuid }: { organisationUuid?: string }) {
  const { data: session, status } = useSession();
  if (status === 'loading') return <OrganisationProfileSkeleton />;
  if (status === 'unauthenticated') return <ProfileSignInPrompt />;
  const uuid = organisationUuid ?? session?.identity?.organisationUuid ?? '';
  return <OrganisationProfile key={uuid} organisationUuid={uuid} />;
}
