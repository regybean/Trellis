import Stripe from 'stripe';

import type { SubscriptionCache } from '@acme/subscriptions';

import { env } from '../../env';

export interface StripeCustomer {
  id: string;
  email: string | null;
}

export type STRIPE_SUB_CACHE = SubscriptionCache;

const stripe = env.STRIPE_CONNECTION;

export const localstripeMode = stripe.mode === 'localstripe';

let _stripe: Stripe | null = null;

export function getStripe(): Stripe {
  if (!_stripe) {
    if (!env.STRIPE_SECRET_KEY) {
      throw new Error('STRIPE_SECRET_KEY is required');
    }
    _stripe = new Stripe(env.STRIPE_SECRET_KEY, {
      httpClient: Stripe.createFetchHttpClient(),
      ...localstripeConfig(),
    });
  }
  return _stripe;
}

function localstripeConfig() {
  if (stripe.mode !== 'localstripe') return {};
  const url = new URL(stripe.apiBase);
  const isHttps = url.protocol === 'https:';
  const protocol: 'http' | 'https' = isHttps ? 'https' : 'http';
  return {
    host: url.hostname,
    port: Number(url.port) || (isHttps ? 443 : 80),
    protocol,
  };
}
