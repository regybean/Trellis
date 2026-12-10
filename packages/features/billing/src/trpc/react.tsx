'use client';

import { createFeatureClient } from '@acme/hooks';

import type { AppRouter } from '../api/root';
import { env } from '../env';

const client = createFeatureClient<AppRouter>({
  keyPrefix: 'billing',
  nodeEnv: env.NODE_ENV,
  transport: 'batch-stream',
});

export const TRPCProvider = client.FeatureTRPCProvider;
export const useTRPC = client.useTRPC;
