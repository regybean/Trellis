// See ../docs/adr/0001-entitlements-injection-seam.md

/** The three subscription tiers, ordered `Basic < Standard < Pro`. */
export type SubscriptionTier = 'Basic' | 'Standard' | 'Pro';

type SubscriptionStatus =
  | 'active'
  | 'past_due'
  | 'unpaid'
  | 'canceled'
  | 'incomplete'
  | 'incomplete_expired'
  | 'trialing'
  | 'paused';

/** Neutral subscription state; `{ status: 'none' }` is the no-billing state. */
export type SubscriptionCache =
  | { status: 'none' }
  | {
      status: SubscriptionStatus;
      subscriptionId: string | null;
      product: string | null;
      priceId: string | null;
      currentPeriodStart: number | null;
      currentPeriodEnd: number | null;
      cancelAtPeriodEnd: boolean;
      paymentMethod: { brand: string | null; last4: string | null } | null;
    };

/** A user's current Credit balance for their tier within the billing window. */
export interface CreditBalance {
  remaining: number;
  limit: number;
  resetAt: number;
}

/** The resolved entitlements for a caller: subscription + tier + credits. */
export interface Entitlements {
  subscription: SubscriptionCache;
  tier: SubscriptionTier;
  credits: CreditBalance;
}

/** Injected entitlements policy; apps wire a concrete provider into the request context. */
export interface EntitlementsProvider {
  /** Resolve the caller's current entitlements (subscription + tier + credits). */
  resolve(userId: string | null): Promise<Entitlements>;
  /** Decrement the caller's Credit balance after a guarded request. */
  consume(
    userId: string,
    tier: SubscriptionTier,
    amount: number,
  ): Promise<void>;
  /**
   * Credit `amount` back to the caller's balance; the inverse of `consume`.
   * Idempotency is the caller's concern.
   */
  refund(userId: string, tier: SubscriptionTier, amount: number): Promise<void>;
  /** Tier ordering test: `true` when `tier` is at least `minTier`. */
  isTierAtLeast(tier: SubscriptionTier, minTier: SubscriptionTier): boolean;
}
