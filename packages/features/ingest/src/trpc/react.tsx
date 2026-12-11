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

/** Empty this feature's persisted cache (`rq-ingest`). */
export const clearIngestPersistedCache = client.clearPersistedCache;
