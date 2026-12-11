'use client';

import type { ReactNode } from 'react';
import { createContext, useContext } from 'react';

/**
 * The viewer's auth state as features see it. `userId` is a string exactly
 * when `isSignedIn`. Build with {@link loadingAuthStatus} /
 * {@link resolvedAuthStatus}.
 */
export type AuthStatus =
  | { isLoaded: false; isSignedIn: false; userId: null }
  | { isLoaded: true; isSignedIn: false; userId: null }
  | { isLoaded: true; isSignedIn: true; userId: string };

/** Before the provider has resolved a session even once. */
export const loadingAuthStatus: AuthStatus = {
  isLoaded: false,
  isSignedIn: false,
  userId: null,
};

/**
 * A resolved session from the viewer's id, or `null` when signed out.
 */
export function resolvedAuthStatus(userId: string | null): AuthStatus {
  return userId === null
    ? { isLoaded: true, isSignedIn: false, userId: null }
    : { isLoaded: true, isSignedIn: true, userId };
}

const AuthStatusContext = createContext<AuthStatus | null>(null);

/**
 * Supplies the app-resolved auth state to features via `useAuthStatus`.
 */
export function AuthStatusProvider({
  status,
  children,
}: {
  status: AuthStatus;
  children: ReactNode;
}) {
  return (
    <AuthStatusContext.Provider value={status}>
      {children}
    </AuthStatusContext.Provider>
  );
}

/**
 * Read the viewer's auth state. Throws when no `AuthStatusProvider` is mounted.
 */
export function useAuthStatus() {
  const status = useOptionalAuthStatus();

  if (!status) {
    throw new Error(
      'useAuthStatus must be used within an <AuthStatusProvider>. The app owns auth resolution and supplies it.',
    );
  }

  return status;
}

/**
 * Read the viewer's auth state, or `null` when no `AuthStatusProvider` is
 * mounted. `null` means the app does no auth, not signed out.
 */
export function useOptionalAuthStatus() {
  return useContext(AuthStatusContext);
}
