import 'server-only';

import { cache } from 'react';
import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query';

import { createAppQueryClient } from '@acme/hooks';

import type { AppRouter } from '../api/root';
import type { BillingContext } from '../api/trpc';
import { appRouter } from '../api/root';

const getQueryClient = cache(createAppQueryClient);

export function createServerTRPC(opts: BillingContext) {
  const createContext = cache(() => {
    const heads = new Headers(opts.headers);
    heads.set('x-trpc-source', 'rsc');

    return { ...opts, headers: heads };
  });

  return createTRPCOptionsProxy<AppRouter>({
    router: appRouter,
    ctx: createContext,
    queryClient: getQueryClient,
  });
}

export function HydrateClient(props: { children: React.ReactNode }) {
  const queryClient = getQueryClient();
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      {props.children}
    </HydrationBoundary>
  );
}
