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
 * Terminal (non-subscription) data link. `http` is a plain, unbatched link
 * (subscription-only features that never issue queries); `batch-stream` batches
 * and streams query/mutation responses; `blob-batch-stream` adds a split so
 * non-JSON-serialisable inputs (file uploads) bypass SuperJSON and go over a
 * raw `httpLink`, everything else over the batch-stream link.
 */
type Transport = 'http' | 'batch-stream' | 'blob-batch-stream';

interface PersisterConfig {
  /**
   * Composed into the persister `buster` (`appVersion:scopeKey`) so a deploy
   * that changes the data shape discards prior snapshots on restore. Chat passes
   * `env.NEXT_PUBLIC_APP_VERSION`; feedback and ingest pin their own data-shape
   * version.
   */
  appVersion: string;
  /**
   * Max age of a persisted entry in ms (chat 7d, feedback and ingest 24h).
   * Required, not defaulted: it is also the `gcTime` every persisted query gets,
   * and the persister needs `gcTime >= maxAge` or an entry is garbage-collected
   * in memory before its stored copy expires.
   */
  maxAge: number;
}

interface FeatureClientOptions {
  /**
   * The feature's identifier. Drives three things at once: the tRPC mount URL
   * (`/api/trpc/<keyPrefix>`), the TanStack-Query `keyPrefix` (namespaces query
   * keys so co-mounted features never collide in the app's one cache), and the
   * persister store name (`rq-<keyPrefix>`).
   */
  keyPrefix: string;
  /**
   * The feature's validated `env.NODE_ENV`. Passed in rather than read here so
   * `@acme/hooks` stays env-agnostic (the feature owns its validated env). Drives
   * the MSW test seam (`'test'`) and the dev-only `loggerLink`.
   *
   * A feature that owns no env module has nothing to narrow the raw variable
   * with — it passes `resolveNodeEnv(process.env.NODE_ENV)` instead, and needs
   * no env module to do it.
   */
  nodeEnv: NodeEnv;
  /** Terminal (non-subscription) data link — see {@link Transport}. */
  transport: Transport;
  /**
   * `true` for features with a subscription (chat/ingest/notifications SSE):
   * the links split subscriptions onto `httpSubscriptionLink` — including in
   * tests, where the SSE half stays silent (jsdom can't connect) while
   * queries/mutations still go over the MSW-interceptable `httpLink`.
   */
  subscriptions?: boolean;
  /**
   * Opt into the [ADR 0001](../docs/adr/0001-per-query-indexeddb-persister.md)
   * per-query IndexedDB persister. Present ⇒ the provider's `scopeKey` prop
   * builds a persister that `usePersistedQueryOptions()` hands to the queries
   * the feature marks (browser only, and only when IndexedDB exists). Absent ⇒
   * the feature is always network-only.
   */
  persister?: PersisterConfig;
}

/**
 * The cache policy every persisted query carries, before the persister itself.
 *
 * `staleTime: 0` is load-bearing and belongs HERE rather than on a client
 * default. On a cold open the persister *is* the queryFn: it restores the
 * snapshot, returns it, then schedules the background refetch only
 * `if (query.isStale())` — a check that reads `staleTime` and ignores
 * `refetchOnMount`. So any `staleTime > 0` serves a restored snapshot WITHOUT
 * revalidating, silently turning stale-while-revalidate into serve-stale.
 * Shipped in the same spread as the persister, the two cannot drift apart.
 */
const persistedQueryDefaults = { meta: persistMeta, staleTime: 0 };

/**
 * Build a feature's `'use client'` tRPC provider + hooks. Returns the provider
 * (`FeatureTRPCProvider` — it is a tRPC provider, NOT a `QueryClientProvider`;
 * the app owns the one of those), `useTRPC` / `useTRPCClient`, a
 * `usePersistedQueryOptions` carrying the cache policy for the feature's
 * persisted queries, and `clearPersistedCache` for the app's logout path.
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
   * The full cache policy for one query this feature persists
   * ([ADR 0001](../docs/adr/0001-per-query-indexeddb-persister.md)) —
   * `meta: persistMeta`, the persister, `gcTime` pinned to its `maxAge`, and
   * the `staleTime: 0` that keeps the restore stale-while-revalidate rather
   * than serve-stale. Spread it into the query's options:
   *
   * ```ts
   * const persisted = usePersistedQueryOptions();
   * useQuery(trpc.chat.get.queryOptions({ sessionId }, { retry: false, ...persisted }));
   * ```
   *
   * The same spread fits a paginated query's `infiniteQueryOptions` — the
   * persister's type carries a page param, so a feature never has to choose
   * between persistence and pagination, and never asserts a type here.
   *
   * Without a persister — no `scopeKey`, no IndexedDB, or a feature that never
   * opted in — it degrades to the `meta` mark and `staleTime: 0`, both no-ops:
   * the query is simply network-only, exactly as before.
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
   * Empty this feature's persisted cache (`rq-<keyPrefix>`). App-driven: full
   * apps call it — alongside `queryClient.clear()` — on the logout path so a
   * shared machine never leaks one user's data to the next; slim apps have no
   * logout and never call it. Safe no-op if storage is unavailable.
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
