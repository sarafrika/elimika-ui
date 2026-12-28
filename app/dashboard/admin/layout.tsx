import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { ModeratorScope } from '@/src/features/admin/components/moderator-scope';
import { assertRoleAccess } from '@/src/features/dashboard/server/entry-target';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const { redirectTo, moderatorOnly } = await assertRoleAccess('admin');
  if (redirectTo) redirect(redirectTo);

  return moderatorOnly ? <ModeratorScope>{children}</ModeratorScope> : <>{children}</>;
}
