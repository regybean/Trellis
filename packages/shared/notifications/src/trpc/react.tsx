'use client';

import { createFeatureClient } from '@acme/hooks';

import type { AppRouter } from '../api/root';
import { env } from '../env';

const client = createFeatureClient<AppRouter>({
  keyPrefix: 'notifications',
  nodeEnv: env.NODE_ENV,
  transport: 'http',
  subscriptions: true,
});

export const useTRPC = client.useTRPC;
export const NotificationsTRPCProvider = client.FeatureTRPCProvider;
