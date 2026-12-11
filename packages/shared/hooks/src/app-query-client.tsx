'use client';

import type { ReactNode } from 'react';
import { useState } from 'react';
import {
  defaultShouldDehydrateQuery,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import SuperJSON from 'superjson';

/**
 * Build an app's `QueryClient` with SuperJSON dehydrate/hydrate and pending
 * queries dehydrated for streamed SSR.
 */
export const createAppQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      dehydrate: {
        serializeData: SuperJSON.serialize,
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) ||
          query.state.status === 'pending',
      },
      hydrate: {
        deserializeData: SuperJSON.deserialize,
      },
    },
  });

/** Mount one `QueryClient` per tree, for apps whose framework does not own one. */
export function AppQueryClientProvider({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createAppQueryClient);

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
