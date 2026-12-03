import { OrganisationProfileSkeleton } from '@/components/organisation-profile/OrganisationProfileSkeleton';

export default function Loading() {
  return (
    <main className='mx-auto w-full max-w-[1600px] p-6'>
      <OrganisationProfileSkeleton />
    </main>
  );
}
