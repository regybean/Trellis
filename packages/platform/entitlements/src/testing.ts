import type {
  CreditBalance,
  Entitlements,
  EntitlementsProvider,
  SubscriptionCache,
  SubscriptionTier,
} from './types';
import { isTierAtLeast } from './tiers';

/** The billing knobs a test varies per caller. */
export interface TestEntitlementsOptions {
  tier: SubscriptionTier;
  credits: CreditBalance;
}

function subscriptionForTier(tier: SubscriptionTier): SubscriptionCache {
  if (tier === 'Basic') return { status: 'none' };
  const periodStart = Math.floor(Date.now() / 1000);
  return {
    status: 'active',
    subscriptionId: 'sub_test',
    product: tier === 'Standard' ? 'prod_standard_test' : 'prod_pro_test',
    priceId: tier === 'Standard' ? 'price_standard_test' : 'price_pro_test',
    currentPeriodStart: periodStart,
    currentPeriodEnd: periodStart + 86_400 * 30,
    cancelAtPeriodEnd: false,
    paymentMethod: null,
  };
}

function resolveEntitlements(opts: TestEntitlementsOptions): Entitlements {
  return {
    subscription: subscriptionForTier(opts.tier),
    tier: opts.tier,
    credits: opts.credits,
  };
}

/**
 * A mock `EntitlementsProvider`: `resolve` echoes the tier/credits with a
 * tier-faithful subscription, `consume` and `refund` are no-ops (no Redis —
 * the real Redis-backed ledger is covered in `@acme/subscriptions`), and
 * `isTierAtLeast` is the REAL ordering from this package so tier gates behave
 * exactly as in production.
 */
export function createMockEntitlements(opts: TestEntitlementsOptions) {
  const resolved = resolveEntitlements(opts);
  return {
    resolve: () => Promise.resolve(resolved),
    consume: () => Promise.resolve(),
    refund: () => Promise.resolve(),
    isTierAtLeast,
  } satisfies EntitlementsProvider;
}
