import { redirect } from 'next/navigation';
import { ProfileProviders } from '@/context/profile-providers';
import { SignOutButton } from '@/src/features/auth/SignOutButton';
import { normalizeStoredUserDomain } from '@/src/features/dashboard/lib/active-domain-storage';
import { getRequestSession } from '@/src/features/dashboard/server/entry-target';
import { ApplicationWaitingScreen } from '@/src/features/onboarding/components/ApplicationWaitingScreen';
import { OnboardingFormPageShell } from '@/src/features/onboarding/components/OnboardingFormPageShell';

export default async function AwaitingApprovalPage({
  searchParams,
}: {
  searchParams: Promise<{ domain?: string }>;
}) {
  const session = await getRequestSession();
  if (!session?.user) redirect('/');
  const { domain } = await searchParams;
  return (
    <ProfileProviders>
      {/* Outside the screen, so every state of it, empty and failed included, offers a way out. */}
      <div className='bg-background px-4 pt-6'>
        <div className='mx-auto flex max-w-7xl justify-end'>
          <SignOutButton />
        </div>
      </div>
      <OnboardingFormPageShell>
        <ApplicationWaitingScreen preferredDomain={normalizeStoredUserDomain(domain)} />
      </OnboardingFormPageShell>
    </ProfileProviders>
  );
}
