import type { PersistedQuery } from '@tanstack/query-persist-client-core';
import type {
  Query,
  QueryFunction,
  QueryFunctionContext,
  QueryKey,
} from '@tanstack/react-query';
import { experimental_createQueryPersister } from '@tanstack/query-persist-client-core';
import { clear, createStore, del, get, set } from 'idb-keyval';

// See ../docs/adr/0001-per-query-indexeddb-persister.md

/**
 * Opts a query into persistence: `useQuery({ queryKey, queryFn, meta: persistMeta })`.
 */
export const persistMeta = { persist: true } satisfies Record<string, unknown>;

type UpstreamPersisterFn = ReturnType<
  typeof experimental_createQueryPersister<PersistedQuery>
>['persisterFn'];

/**
 * Per-query persister usable on plain and infinite queries. Upstream's
 * `persisterFn` types its `queryFn` without a page param, so it fits no
 * infinite-query slot.
 */
export type FeatureQueryPersister = <T, TQueryKey extends QueryKey, TPageParam>(
  queryFn: QueryFunction<T, TQueryKey, TPageParam>,
  context: QueryFunctionContext<TQueryKey>,
  query: Query,
) => Promise<T>;

/**
 * Upstream's `QueryPersister` types `context` without a page param but the
 * `queryFn` it calls with one; at runtime the forwarded context carries it.
 */
function pagedPersister(
  persisterFn: UpstreamPersisterFn,
): FeatureQueryPersister {
  return <T, TQueryKey extends QueryKey, TPageParam>(
    queryFn: QueryFunction<T, TQueryKey, TPageParam>,
    context: QueryFunctionContext<TQueryKey>,
    query: Query,
  ) =>
    persisterFn<T, TQueryKey>(
      (forwarded) =>
        queryFn(forwarded as QueryFunctionContext<TQueryKey, TPageParam>),
      context,
      query,
    );
}

interface QueryPersisterOptions {
  /**
   * The feature's `keyPrefix` (e.g. `'chat'`). Names the IndexedDB store
   * `rq-<keyPrefix>`.
   */
  keyPrefix: string;
  /**
   * Per-user scope (user id, or `'anon'` without auth). Composed into `buster`.
   */
  scopeKey: string;
  /**
   * App version. Composed into `buster`.
   */
  appVersion: string;
  /**
   * Max age of a persisted entry in ms; older entries are discarded on restore.
   * Defaults to 24h. Requires `gcTime >= maxAge`.
   */
  maxAge?: number;
}

function featureStore(keyPrefix: string) {
  return createStore(`rq-${keyPrefix}`, 'cache');
}

/**
 * Build an IndexedDB-backed per-query persister. Only queries marked with
 * `persistMeta` are stored, as structured clones.
 */
export function createQueryPersister({
  keyPrefix,
  scopeKey,
  appVersion,
  maxAge,
}: QueryPersisterOptions) {
  const store = featureStore(keyPrefix);

  const { persisterFn } = experimental_createQueryPersister<PersistedQuery>({
    storage: {
      getItem: (key) => get(key, store),
      setItem: (key, value) => set(key, value, store),
      removeItem: (key) => del(key, store),
    },
    buster: `${appVersion}:${scopeKey}`,
    maxAge,
    serialize: (persistedQuery) => persistedQuery,
    deserialize: (persistedQuery) => persistedQuery,
    filters: { predicate: (query) => query.meta?.persist === true },
  });

  return pagedPersister(persisterFn);
}

/**
 * Empty a feature's persisted cache (`rq-<keyPrefix>`).
 */
export function clearPersistedCache(keyPrefix: string) {
  return clear(featureStore(keyPrefix));
}
