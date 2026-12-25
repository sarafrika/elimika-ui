'use client';

import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';

/** The admin pages a course moderator may open: the course review queue, a course, and their notifications. */
const MODERATOR_PATHS = ['/dashboard/admin/courses', '/dashboard/admin/notifications', '/dashboard/courses', '/dashboard/notifications'];

export const isModeratorPath = (pathname: string) =>
  MODERATOR_PATHS.some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`));

/**
 * Keeps a course moderator on course review. The server already refuses them everything else; this
 * sends them to the review queue instead of a page full of refusals.
 */
export function ModeratorScope({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const allowed = isModeratorPath(pathname);

  useEffect(() => {
    if (!allowed) router.replace('/dashboard/admin/courses');
  }, [allowed, router]);

  return allowed ? <>{children}</> : null;
}
