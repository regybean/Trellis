import { nsKey, redis } from '@acme/redis';

import type { SubscriptionCache, SubscriptionTier } from './subscription-cache';
import { billingWindow, creditLimitFor } from './credit-policy';

function creditKey(userId: string | null, tier: SubscriptionTier) {
  return nsKey('credits', String(userId), tier);
}

async function read(
  userId: string | null,
  subscription: SubscriptionCache,
  tier: SubscriptionTier,
) {
  const limit = creditLimitFor(tier);
  const window = billingWindow(subscription);
  const key = creditKey(userId, tier);
  const current = await redis.get(key);
  if (current === null) {
    await redis.set(key, String(limit), { EXAT: window.end });
    return { remaining: limit, limit, resetAt: window.end };
  }
  const remaining = Math.max(0, Number.parseInt(current, 10) || 0);
  const ttl = await redis.ttl(key);
  const resetAt = ttl > 0 ? Math.floor(Date.now() / 1000) + ttl : window.end;
  return { remaining, limit, resetAt };
}

async function consume(userId: string, tier: SubscriptionTier, amount: number) {
  await redis.decrBy(creditKey(userId, tier), amount);
}

async function refund(userId: string, tier: SubscriptionTier, amount: number) {
  await redis.incrBy(creditKey(userId, tier), amount);
}

async function reset(
  userId: string,
  subscription: SubscriptionCache,
  tier: SubscriptionTier,
) {
  const limit = creditLimitFor(tier);
  const window = billingWindow(subscription);
  await redis.set(creditKey(userId, tier), String(limit), {
    EXAT: window.end,
  });
  return { tier, limit, resetAt: window.end };
}

async function maxOut(
  userId: string,
  subscription: SubscriptionCache,
  tier: SubscriptionTier,
) {
  const previousLimit = creditLimitFor(tier);
  const window = billingWindow(subscription);
  await redis.set(creditKey(userId, tier), '0', { EXAT: window.end });
  return { tier, previousLimit, resetAt: window.end };
}

async function overrideExpiry(
  userId: string,
  tier: SubscriptionTier,
  expiresAt: number,
) {
  const key = creditKey(userId, tier);
  // ttl: -2 missing, -1 exists-without-expiry, >0 seconds remaining.
  const ttl = await redis.ttl(key);
  const keyExisted = ttl !== -2;
  const previousExpiryTimestamp =
    ttl > 0 ? Math.floor(Date.now() / 1000) + ttl : null;
  await (keyExisted
    ? redis.expireAt(key, expiresAt)
    : redis.set(key, String(creditLimitFor(tier)), { EXAT: expiresAt }));
  return { tier, keyExisted, previousExpiryTimestamp };
}

async function status(
  userId: string,
  subscription: SubscriptionCache,
  tier: SubscriptionTier,
) {
  const key = creditKey(userId, tier);
  const { remaining, limit, resetAt } = await read(userId, subscription, tier);
  const keyExists = (await redis.exists(key)) === 1;
  return { tier, remaining, limit, resetAt, keyExists };
}

export const credits = {
  read,
  consume,
  refund,
  reset,
  maxOut,
  overrideExpiry,
  status,
};
