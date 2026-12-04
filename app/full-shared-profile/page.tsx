import type { Metadata } from 'next';
import { PublicTopNav } from '@/components/PublicTopNav';
import { FullSharedProfile } from './profile-client';

export const metadata: Metadata = {
  title: 'Organisation profile | Elimika',
  description:
    'Explore an organisation’s profile, approved courses, public classes, instructors and training locations.',
};

export default async function FullSharedProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ organisationUuid?: string }>;
}) {
  const { organisationUuid } = await searchParams;
  return (
    <div className='bg-background text-foreground min-h-screen'>
      <PublicTopNav />
      <main className='mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8'>
        <FullSharedProfile organisationUuid={organisationUuid} />
      </main>
    </div>
  );
}
