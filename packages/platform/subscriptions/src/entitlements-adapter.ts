import type { EntitlementsProvider } from '@acme/entitlements';
import { isTierAtLeast } from '@acme/entitlements';

import type { PlanIds } from './subscriptions';
import { credits } from './credits';
import {
  getSubscriptionType,
  getUserSubscriptionFromRedis,
} from './subscriptions';

export function createSubscriptionsEntitlements(
  planIds: PlanIds,
): EntitlementsProvider {
  return {
    async resolve(userId) {
      const subscription = await getUserSubscriptionFromRedis(userId);
      const tier = getSubscriptionType(subscription, planIds);
      const balance = await credits.read(userId, subscription, tier);
      return { subscription, tier, credits: balance };
    },
    consume(userId, tier, amount) {
      return credits.consume(userId, tier, amount);
    },
    refund(userId, tier, amount) {
      return credits.refund(userId, tier, amount);
    },
    isTierAtLeast,
  };
}
