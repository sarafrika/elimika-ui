import { Skeleton } from '@/components/ui/skeleton';

export function OrganisationProfileSkeleton() {
  return (
    <div className='space-y-6' role='status' aria-label='Loading organisation profile'>
      <Skeleton className='h-64 w-full rounded-2xl' />
      <Skeleton className='h-12 w-full' />
      <div className='grid gap-6 lg:grid-cols-[280px_1fr]'>
        <Skeleton className='h-96 w-full rounded-xl' />
        <div className='space-y-6'>
          <Skeleton className='h-48 w-full rounded-xl' />
          <div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-3'>
            {['first', 'second', 'third'].map(key => (
              <Skeleton key={key} className='h-72 w-full rounded-xl' />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
