'use client';

import { createFeatureClient } from '@acme/hooks';

import type { AppRouter } from '../api/root';
import { env } from '../env';

const FEEDBACK_PERSIST_MAX_AGE = 24 * 60 * 60 * 1000;

const FEEDBACK_PERSIST_VERSION = 'v1';

const client = createFeatureClient<AppRouter>({
  keyPrefix: 'feedback',
  nodeEnv: env.NODE_ENV,
  transport: 'batch-stream',
  persister: {
    appVersion: FEEDBACK_PERSIST_VERSION,
    maxAge: FEEDBACK_PERSIST_MAX_AGE,
  },
});

// One binding at a time, NOT `export const { … } = client` — see chat's note:
// a `'use client'` module's exports must be statically named or Next's
// client-reference manifest misses them and the provider resolves to undefined.
export const TRPCProvider = client.FeatureTRPCProvider;
export const useTRPC = client.useTRPC;

export const usePersistedQueryOptions = client.usePersistedQueryOptions;

/**
 * Empty the feedback feature's persisted cache (`rq-feedback`). App-driven: the
 * full apps call this — alongside `queryClient.clear()` — on the logout path so a
 * shared machine never leaks one user's Rating state to the next. Slim apps have
 * no logout and never call it. Safe no-op if storage is unavailable.
 */
export const clearPersistedCache = client.clearPersistedCache;
