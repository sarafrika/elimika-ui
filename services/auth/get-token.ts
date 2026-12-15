'use server';

import { headers } from 'next/headers';
import { auth } from '.';

/**
 * The access token for API calls made on the server (see hey-api.ts and fetch-client.ts).
 *
 * This is a server action only so modules shared with the browser can import it, which
 * also lets the browser invoke it. Those calls carry the `next-action` header; refuse them
 * so the token never reaches the browser. No server action makes API calls with it.
 */
export const getAuthToken = async () => {
  if ((await headers()).has('next-action')) return undefined;
  const session = await auth();
  return session?.user?.accessToken;
};
