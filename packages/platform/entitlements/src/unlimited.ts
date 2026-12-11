import type { EntitlementsProvider } from './types';
import { isTierAtLeast } from './tiers';

const UNLIMITED = Number.MAX_SAFE_INTEGER;

/**
 * Entitlements for a deployment with no billing: every caller is `Pro` with
 * effectively infinite credits; `consume` is a no-op.
 */
export const unlimitedEntitlements: EntitlementsProvider = {
  resolve() {
    return Promise.resolve({
      subscription: { status: 'none' },
      tier: 'Pro',
      credits: { remaining: UNLIMITED, limit: UNLIMITED, resetAt: 0 },
    });
  },
  consume() {
    return Promise.resolve();
  },
  refund() {
    return Promise.resolve();
  },
  isTierAtLeast,
};
