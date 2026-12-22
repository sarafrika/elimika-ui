'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { extractList } from '@/lib/api-helpers';
import { getGuardiansOptions } from '@/services/client/@tanstack/react-query.gen';
import type { StudentGuardian } from '@/services/client/types.gen';

export function GuardianSettingsPanel({
  studentUuid,
  minor,
}: {
  studentUuid?: string;
  minor: boolean;
}) {
  if (minor && !studentUuid) {
    return (
      <p className='text-muted-foreground text-sm'>
        Student profile information is not available.
      </p>
    );
  }
  if (!minor) {
    return (
      <Card>
        <CardHeader><CardTitle>Guardian contacts</CardTitle></CardHeader>
        <CardContent className='space-y-4'>
          <p className='text-muted-foreground text-sm'>
            Add or update primary and secondary guardian names and mobile numbers.
          </p>
          <Button asChild>
            <Link href='/dashboard/student/profile/guardian-information'>Edit guardian contacts</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }
  return <LinkedGuardians studentUuid={studentUuid!} />;
}

function LinkedGuardians({ studentUuid }: { studentUuid: string }) {
  const query = useQuery({
    ...getGuardiansOptions({ path: { studentUuid } }),
    enabled: Boolean(studentUuid),
    retry: false,
  });

  if (query.isPending) return <Skeleton className='h-48 w-full rounded-xl' />;
  if (query.isError) {
    return (
      <EmptyState
        title='Unable to load parent or guardian information'
        description='Try again to view the adults linked to your account.'
        action={
          <Button variant='outline' onClick={() => void query.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }
  const guardians = extractList<StudentGuardian>(query.data);
  return (
    <Card>
      <CardHeader><CardTitle>Parent or guardian</CardTitle></CardHeader>
      <CardContent className='space-y-4'>
        {guardians.length ? (
          guardians.map((guardian, index) => (
            <section
              key={guardian.uuid ?? guardian.link_uuid ?? `${guardian.name}-${index}`}
              className='border-border space-y-1 rounded-lg border p-4 text-sm'
            >
              <h3 className='font-semibold'>
                {guardian.name || (index === 0 ? 'Parent or guardian' : `Guardian ${index + 1}`)}
              </h3>
              <p>
                <span className='text-muted-foreground'>Relationship: </span>
                {guardian.relationship_type ?? 'Not provided'}
              </p>
              <p>
                <span className='text-muted-foreground'>Email: </span>
                {guardian.email ?? 'Not provided'}
              </p>
              <p>
                <span className='text-muted-foreground'>Phone: </span>
                {guardian.phone ?? 'Not provided'}
              </p>
              <p>
                <span className='text-muted-foreground'>Link status: </span>
                {guardian.status ?? 'Not provided'}
              </p>
              {guardian.linked_at ? (
                <p>
                  <span className='text-muted-foreground'>Linked: </span>
                  {new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
                    new Date(guardian.linked_at)
                  )}
                </p>
              ) : null}
            </section>
          ))
        ) : (
          <p className='text-muted-foreground text-sm'>
            No parent or guardian has been linked to this student account yet.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
