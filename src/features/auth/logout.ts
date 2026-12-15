'use client';

import type { QueryClient } from '@tanstack/react-query';
import { useQueryClient } from '@tanstack/react-query';
import { getSession, signIn, signOut } from 'next-auth/react';
import { useCallback } from 'react';
import { CLIENT_QUERY_CACHE_STORAGE_KEY } from '@/lib/query-client';
import { appStore } from '@/store/app-store';
import { useCartStore } from '@/store/cart-store';
import { useStudentStore } from '@/store/student-store';
import { clearAllPersistedDashboardDomains } from '@/src/features/dashboard/lib/active-domain-storage';

type LogoutOptions = {
  callbackUrl?: string;
  /** Go straight to the sign-in form instead of `callbackUrl`, e.g. to sign in as someone else. */
  signInAgain?: boolean;
  clearDomain?: () => void;
  clearProfile?: () => void;
};

function clearPersistedStores() {
  appStore.setState({ data: {} });
  useCartStore.getState().clearCart();
  useStudentStore.setState({ student: null, loading: false });

  void appStore.persist.clearStorage();
  void useCartStore.persist.clearStorage();
  void useStudentStore.persist.clearStorage();
}

function clearClientAuthCache(queryClient: QueryClient) {
  queryClient.clear();
  clearPersistedStores();
  clearAllPersistedDashboardDomains();
  if (typeof window !== 'undefined') {
    window.sessionStorage.removeItem(CLIENT_QUERY_CACHE_STORAGE_KEY);
  }
}

const MAX_SIGN_OUT_ATTEMPTS = 3;

// The auth middleware re-issues the session cookie on every /api/proxy response, so a
// request still in flight when sign-out clears the cookie writes it back and the user stays
// signed in. Abort queries first, then confirm the session is really gone.
async function signOutCompletely() {
  for (let attempt = 0; attempt < MAX_SIGN_OUT_ATTEMPTS; attempt++) {
    await signOut({ redirect: false });
    if (!(await getSession())) return;
  }
}

export function useLogout() {
  const queryClient = useQueryClient();

  return useCallback(
    async ({ callbackUrl = '/', signInAgain, clearDomain, clearProfile }: LogoutOptions = {}) => {
      await queryClient.cancelQueries();
      clearClientAuthCache(queryClient);
      clearDomain?.();
      clearProfile?.();
      await signOutCompletely();
      if (signInAgain) {
        // The signOut event has ended the Keycloak session by now, so Keycloak shows its form.
        await signIn('keycloak', { redirectTo: `${window.location.origin}/dashboard` });
        return;
      }
      window.location.assign(callbackUrl);
    },
    [queryClient]
  );
}
