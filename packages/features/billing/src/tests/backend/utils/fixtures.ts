import type { Stripe } from 'stripe';

import { nsKey, redis } from '@acme/redis';
import { setStripeCustomerId } from '@acme/subscriptions';

import type { SubscriptionData } from '../../../components/admin/subscription-details-display.tsx';

type SubscriptionStatus = Stripe.Subscription.Status | 'none';
type SubscriptionTier = 'Basic' | 'Standard' | 'Pro';

function generateId(): string {
  return crypto.randomUUID();
}

export function createTestUserId(suffix?: string): string {
  return `user_test_${suffix ?? generateId().slice(0, 8)}`;
}

export function createTestCustomerId(): string {
  return `cus_test_${generateId().slice(0, 8)}`;
}

export function createTestSubscriptionId(): string {
  return `sub_test_${generateId().slice(0, 8)}`;
}

export function createTestProductId(): string {
  return `prod_test_${generateId().slice(0, 8)}`;
}

export interface CreateTestSubscriptionOptions {
  userId: string;
  status?: SubscriptionStatus;
  product?: string;
  tier?: SubscriptionTier;
}

export async function createTestSubscription(
  opts: CreateTestSubscriptionOptions,
): Promise<SubscriptionData> {
  const subscription: SubscriptionData = {
    subscription: {
      subscriptionId:
        opts.status === 'none' ? null : createTestSubscriptionId(),
      product: opts.product ?? null,
      status: opts.status ?? 'none',
      priceId: opts.status === 'none' ? null : 'price_test_12345',
      currentPeriodStart: Math.floor(Date.now() / 1000),
      currentPeriodEnd: Math.floor(Date.now() / 1000) + 86_400 * 30,
      cancelAtPeriodEnd: false,
      paymentMethod:
        opts.status === 'none'
          ? null
          : {
              brand: 'visa',
              last4: '4242',
            },
    },
  };

  const key = nsKey('subscription', opts.userId);
  await redis.set(key, JSON.stringify(subscription));

  return subscription;
}

export async function setupTestCredits(
  userId: string,
  tier: 'Basic' | 'Standard' | 'Pro' = 'Basic',
  remaining = 100,
): Promise<void> {
  const key = nsKey('credits', userId, tier);
  await redis.set(key, remaining.toString());
}

export async function getTestCredits(
  userId: string,
  tier: 'Basic' | 'Standard' | 'Pro' = 'Basic',
): Promise<number> {
  const key = nsKey('credits', userId, tier);
  const value = await redis.get(key);
  return value ? Number(value) : 0;
}

export async function setupTestStripeCustomer(
  userId: string,
  customerId?: string,
): Promise<string> {
  const custId = customerId ?? createTestCustomerId();
  await setStripeCustomerId(userId, custId);
  return custId;
}
