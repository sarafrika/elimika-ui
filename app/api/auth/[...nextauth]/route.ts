import type { NextRequest } from 'next/server';
import { handlers } from '@/services/auth';
import { toClientSession } from '@/services/auth/client-session';

export const { POST } = handlers;

/** /api/auth/session is read by the browser, so it gets the session without the API tokens. */
export async function GET(request: NextRequest) {
  const response = await handlers.GET(request);
  if (!request.nextUrl.pathname.endsWith('/session') || !response.ok) return response;

  const session = await response.json();
  // Keep the refreshed session cookie and cache headers; the body length changes.
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  return Response.json(toClientSession(session), { status: response.status, headers });
}
