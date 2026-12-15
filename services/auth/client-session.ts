import type { Session } from 'next-auth';

/**
 * The session as the browser may see it. API calls get their token on the server in
 * /api/proxy, so the access and ID tokens never need to leave it.
 */
export function toClientSession(session: Session | null): Session | null {
  if (!session?.user) return session;
  const { accessToken: _accessToken, id_token: _idToken, ...user } = session.user;
  return { ...session, user };
}
