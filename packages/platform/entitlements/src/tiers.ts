import type { SubscriptionTier } from './types';

const TIER_RANK = new Map<SubscriptionTier, number>([
  ['Basic', 0],
  ['Standard', 1],
  ['Pro', 2],
]);

/** `true` when `tier` is at least `minTier` in `Basic < Standard < Pro`. */
export function isTierAtLeast(
  tier: SubscriptionTier,
  minTier: SubscriptionTier,
): boolean {
  return (TIER_RANK.get(tier) ?? 0) >= (TIER_RANK.get(minTier) ?? 0);
}
