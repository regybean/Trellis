import type { SubscriptionCache, SubscriptionTier } from './subscription-cache';
import { env } from './env';

export function creditLimitFor(tier: SubscriptionTier) {
  return env.CREDIT_LIMITS[tier] ?? env.DEFAULT_LIMIT;
}

export function billingWindow(subscription: SubscriptionCache) {
  if (
    subscription.status !== 'active' ||
    !('currentPeriodStart' in subscription) ||
    !subscription.currentPeriodStart ||
    !subscription.currentPeriodEnd
  ) {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(
      now.getFullYear(),
      now.getMonth() + 1,
      0,
      23,
      59,
      59,
      999,
    );
    return {
      start: Math.floor(start.getTime() / 1000),
      end: Math.floor(end.getTime() / 1000),
    };
  }
  return {
    start: subscription.currentPeriodStart,
    end: subscription.currentPeriodEnd,
  };
}
