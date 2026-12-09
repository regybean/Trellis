'use client';

import { createFeatureClient } from '@acme/hooks';

import type { AppRouter } from '../api/root';
import { env } from '../env';

const INGEST_PERSIST_MAX_AGE = 24 * 60 * 60 * 1000;

const INGEST_PERSIST_VERSION = '2';

const client = createFeatureClient<AppRouter>({
  keyPrefix: 'ingest',
  nodeEnv: env.NODE_ENV,
  transport: 'blob-batch-stream',
  subscriptions: true,
  persister: {
    appVersion: INGEST_PERSIST_VERSION,
    maxAge: INGEST_PERSIST_MAX_AGE,
  },
});

// One binding at a time, NOT `export const { … } = client` — see chat's note:
// a `'use client'` module's exports must be statically named or Next's
// client-reference manifest misses them and the provider resolves to undefined.
export const TRPCProvider = client.FeatureTRPCProvider;
export const useTRPC = client.useTRPC;

export const usePersistedQueryOptions = client.usePersistedQueryOptions;

/**
 * Empty ingest's persisted cache (`rq-ingest`). App-driven: the full apps call
 * this — alongside `queryClient.clear()` — on the logout path so a shared
 * machine never leaks one user's Documents to the next; slim apps have no logout
 * and never call it. Safe no-op degradation on storage failure.
 */
export const clearIngestPersistedCache = client.clearPersistedCache;
