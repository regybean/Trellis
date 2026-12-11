'use client';

import type { AnyRouter } from '@trpc/server';
import type { ReactNode } from 'react';
import { createContext, useContext, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  createTRPCClient,
  httpBatchStreamLink,
  httpLink,
  httpSubscriptionLink,
  isNonJsonSerializable,
  loggerLink,
  splitLink,
} from '@trpc/client';
import { createTRPCContext } from '@trpc/tanstack-react-query';
import SuperJSON from 'superjson';

import type { NodeEnv } from './node-env';
import type { FeatureQueryPersister } from './query-persister';
import {
  clearPersistedCache as clearFeatureStore,
  createQueryPersister,
  persistMeta,
} from './query-persister';

// See ../docs/adr/0001-per-query-indexeddb-persister.md
/**
 * Terminal data link. `http`: unbatched. `batch-stream`: batched, streamed.
 * `blob-batch-stream`: as `batch-stream`, but non-JSON inputs (files) go over a
 * raw `httpLink`.
 */
type Transport = 'http' | 'batch-stream' | 'blob-batch-stream';

interface PersisterConfig {
  /**
   * Composed into the persister `buster` (`appVersion:scopeKey`).
   */
  appVersion: string;
  /**
   * Max age of a persisted entry in ms; also the `gcTime` of persisted queries.
   */
  maxAge: number;
}

interface FeatureClientOptions {
  /**
   * Feature id: tRPC URL `/api/trpc/<keyPrefix>`, query-key prefix, and
   * persister store `rq-<keyPrefix>`.
   */
  keyPrefix: string;
  /**
   * The feature's `NODE_ENV` (or `resolveNodeEnv(process.env.NODE_ENV)`).
   * Drives the MSW test seam and the dev `loggerLink`.
   */
  nodeEnv: NodeEnv;
  /** Terminal (non-subscription) data link — see {@link Transport}. */
  transport: Transport;
  /**
   * Route subscriptions over `httpSubscriptionLink`.
   */
  subscriptions?: boolean;
  /**
   * Opt into the per-query IndexedDB persister, keyed by the provider's
   * `scopeKey`. Absent ⇒ network-only.
   */
  persister?: PersisterConfig;
}

/** TanStack's persister refetches a restored entry only `if (query.isStale())`. */
const persistedQueryDefaults = { meta: persistMeta, staleTime: 0 };

/**
 * Build a feature's tRPC provider (not a `QueryClientProvider`), `useTRPC`,
 * `useTRPCClient`, `usePersistedQueryOptions` and `clearPersistedCache`.
 */
export function createFeatureClient<TRouter extends AnyRouter>({
  keyPrefix,
  nodeEnv,
  transport,
  subscriptions = false,
  persister,
}: FeatureClientOptions) {
  const isTest = nodeEnv === 'test';

  const buildPersister = (scopeKey: string | undefined) =>
    persister !== undefined &&
    scopeKey !== undefined &&
    typeof indexedDB !== 'undefined'
      ? createQueryPersister({
          keyPrefix,
          scopeKey,
          appVersion: persister.appVersion,
          maxAge: persister.maxAge,
        })
      : undefined;

  const { useTRPC, useTRPCClient, TRPCProvider } = createTRPCContext<
    TRouter,
    { keyPrefix: true }
  >();

  const FeaturePersisterContext = createContext<
    FeatureQueryPersister | undefined
  >(undefined);

  /**
   * Persistence options to spread into a plain or infinite query; network-only
   * when no persister is available.
   *
   * ```ts
   * const persisted = usePersistedQueryOptions();
   * useQuery(trpc.chat.get.queryOptions({ sessionId }, { retry: false, ...persisted }));
   * ```
   */
  const usePersistedQueryOptions = () => {
    const queryPersister = useContext(FeaturePersisterContext);

    if (queryPersister === undefined || persister === undefined) {
      return persistedQueryDefaults;
    }

    return {
      ...persistedQueryDefaults,
      persister: queryPersister,
      gcTime: persister.maxAge,
    };
  };

  /**
   * Empty this feature's persisted cache (`rq-<keyPrefix>`).
   */
  const clearPersistedCache = () => clearFeatureStore(keyPrefix);

  const buildLinks = () => {
    const url = getBaseUrl() + `/api/trpc/${keyPrefix}`;

    const terminalLink = () => {
      switch (transport) {
        case 'http': {
          return httpLink({ transformer: SuperJSON, url });
        }
        case 'batch-stream': {
          return httpBatchStreamLink({
            transformer: SuperJSON,
            url,
            headers: sourceHeaders,
          });
        }
        case 'blob-batch-stream': {
          return splitLink({
            condition: (op) => isNonJsonSerializable(op.input),
            true: httpLink({
              transformer: {
                serialize: (data: unknown) => data,
                deserialize: SuperJSON.deserialize,
              },
              url,
            }),
            false: httpBatchStreamLink({
              transformer: SuperJSON,
              url,
              headers: sourceHeaders,
            }),
          });
        }
      }
    };

    if (isTest) {
      return subscriptions
        ? [
            splitLink({
              condition: (op) => op.type === 'subscription',
              true: httpSubscriptionLink({ transformer: SuperJSON, url }),
              false: httpLink({ transformer: SuperJSON, url }),
            }),
          ]
        : [httpLink({ transformer: SuperJSON, url })];
    }

    return [
      loggerLink({
        enabled: (op) =>
          nodeEnv === 'development' &&
          op.direction === 'down' &&
          op.result instanceof Error,
      }),
      subscriptions
        ? splitLink({
            condition: (op) => op.type === 'subscription',
            true: httpSubscriptionLink({ transformer: SuperJSON, url }),
            false: terminalLink(),
          })
        : terminalLink(),
    ];
  };

  function FeatureTRPCProvider(
    props: Readonly<{ children: ReactNode; scopeKey?: string }>,
  ) {
    const queryClient = useQueryClient();
    const [queryPersister] = useState(() => buildPersister(props.scopeKey));
    const [trpcClient] = useState(() =>
      createTRPCClient<TRouter>({ links: buildLinks() }),
    );

    return (
      <FeaturePersisterContext.Provider value={queryPersister}>
        <TRPCProvider
          trpcClient={trpcClient}
          queryClient={queryClient}
          keyPrefix={keyPrefix}
        >
          {props.children}
        </TRPCProvider>
      </FeaturePersisterContext.Provider>
    );
  }

  return {
    FeatureTRPCProvider,
    useTRPC,
    useTRPCClient,
    usePersistedQueryOptions,
    clearPersistedCache,
  };
}

function sourceHeaders() {
  const headers = new Headers();
  headers.set('x-trpc-source', 'react');
  return headers;
}

function getBaseUrl() {
  if ('window' in globalThis) return globalThis.location.origin;
  // eslint-disable-next-line no-restricted-properties
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  // eslint-disable-next-line no-restricted-properties
  return `http://localhost:${process.env.PORT ?? 3000}`;
}
