import { redirect } from 'next/navigation';
import { ApplicationSkillsWallet } from '@/src/features/onboarding/components/ApplicationSkillsWallet';
import { OnboardingFormPageShell } from '@/src/features/onboarding/components/OnboardingFormPageShell';
import { normalizeStoredUserDomain } from '@/src/features/dashboard/lib/active-domain-storage';

export default async function ApplicationSkillsWalletPage({
  searchParams,
}: {
  searchParams: Promise<{ domain?: string }>;
}) {
  const { domain } = await searchParams;
  const normalizedDomain = normalizeStoredUserDomain(domain);
  if (normalizedDomain === 'organisation' || normalizedDomain === 'organisation_user') {
    redirect('/onboarding/organisation?step=user-information');
  }

  return (
    <OnboardingFormPageShell>
      <ApplicationSkillsWallet domain={normalizedDomain ?? undefined} />
    </OnboardingFormPageShell>
  );
}
