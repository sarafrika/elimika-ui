'use client';

import { LogOut } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import Spinner from '@/components/ui/spinner';
import { useLogout } from '@/src/features/auth/logout';
import { useUserProfile } from '@/src/features/profile/context/profile-context';

/** Ends the session, Keycloak's included, and opens the sign-in form. */
export function SignOutButton({ className }: { className?: string }) {
  const logout = useLogout();
  const profile = useUserProfile();
  const [signingOut, setSigningOut] = useState(false);

  return (
    <Button
      variant='outline'
      size='sm'
      className={className}
      disabled={signingOut}
      onClick={async () => {
        setSigningOut(true);
        try {
          await logout({ signInAgain: true, clearProfile: profile?.clearProfile });
        } catch {
          setSigningOut(false);
        }
      }}
    >
      {signingOut ? <Spinner /> : <LogOut className='size-4' aria-hidden='true' />}
      Sign out
    </Button>
  );
}
