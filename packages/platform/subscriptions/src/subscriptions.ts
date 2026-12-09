import { z } from 'zod/v4';

import { logger } from '@acme/logger';
import { nsKey, redis } from '@acme/redis';

import type { SubscriptionCache, SubscriptionTier } from './subscription-cache';
import { SubscriptionCacheSchema } from './subscription-cache';

export interface PlanIds {
  standardPlanId: string;
  proPlanId: string;
}

const stripeUserKey = (userId: string | null) =>
  nsKey('stripe', 'user', String(userId));
const stripeCustomerKey = (customerId: string) =>
  nsKey('stripe', 'customer', customerId);

export async function getStripeCustomerId(
  userId: string | null,
): Promise<string | null> {
  return redis.get(stripeUserKey(userId));
}

export async function setStripeCustomerId(
  userId: string,
  customerId: string,
): Promise<void> {
  await redis.set(stripeUserKey(userId), customerId);
}

export async function setSubscriptionCache(
  customerId: string,
  cache: SubscriptionCache,
): Promise<void> {
  await redis.set(stripeCustomerKey(customerId), JSON.stringify(cache));
}

export async function getUserSubscriptionFromRedis(
  userId: string | null,
): Promise<SubscriptionCache> {
  try {
    const stripeCustomerId = await redis.get(stripeUserKey(userId));
    if (!stripeCustomerId) return { status: 'none' } as const;

    const customerDataRaw = await redis.get(
      stripeCustomerKey(stripeCustomerId),
    );
    if (!customerDataRaw) return { status: 'none' } as const;

    const parsed = SubscriptionCacheSchema.safeParse(
      JSON.parse(customerDataRaw),
    );
    if (!parsed.success) {
      logger.warn(
        { validationError: z.treeifyError(parsed.error) },
        'Invalid subscription cache shape, resetting to none',
      );
      return { status: 'none' } as const;
    }
    return parsed.data;
  } catch (error) {
    logger.error({ error }, 'Error getting user subscription from Redis');
    return { status: 'none' } as const;
  }
}

export function getSubscriptionType(
  subscription: SubscriptionCache,
  planIds: PlanIds,
): SubscriptionTier {
  if (subscription.status !== 'active') return 'Basic';
  if (subscription.product === planIds.standardPlanId) return 'Standard';
  if (subscription.product === planIds.proPlanId) return 'Pro';
  return 'Basic';
}
