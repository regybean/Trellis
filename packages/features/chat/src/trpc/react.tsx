'use client';

import { createFeatureClient } from '@acme/hooks';

import type { AppRouter } from '../api/root';
import { env } from '../env';

const CHAT_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

const client = createFeatureClient<AppRouter>({
  keyPrefix: 'chat',
  nodeEnv: env.NODE_ENV,
  transport: 'blob-batch-stream',
  subscriptions: true,
  persister: {
    appVersion: env.NEXT_PUBLIC_APP_VERSION,
    maxAge: CHAT_MAX_AGE,
  },
});

// Re-exported one binding at a time, NOT as `export const { … } = client`.
// These modules are `'use client'` boundaries: Next's client-reference manifest
// is built from statically-named export declarations, and a destructuring
// pattern isn't one — the provider silently resolves to `undefined` in an app
// build ("Element type is invalid" when prerendering). Keep the explicit form.
export const TRPCProvider = client.FeatureTRPCProvider;
export const useTRPC = client.useTRPC;
export const useTRPCClient = client.useTRPCClient;

export const usePersistedQueryOptions = client.usePersistedQueryOptions;

/** Empty this feature's persisted cache (`rq-chat`). */
export const clearChatPersistedCache = client.clearPersistedCache;
