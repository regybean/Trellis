'use client';

import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';

/**
 * When `isSignedIn` goes true → false, clears the app's `QueryClient` and calls
 * `clearStore` to empty persisted stores. Render once per app.
 */
export function useClearCacheOnLogout(
  isSignedIn: boolean,
  clearStore: () => Promise<void>,
) {
  const queryClient = useQueryClient();
  const wasSignedIn = useRef(false);

  useEffect(() => {
    if (isSignedIn) {
      wasSignedIn.current = true;
      return;
    }
    if (wasSignedIn.current) {
      wasSignedIn.current = false;
      queryClient.clear();
      void clearStore();
    }
  }, [isSignedIn, queryClient, clearStore]);
}
