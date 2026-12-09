import { env as billingEnv, toPlanIds } from '@acme/billing/env';
import { createSubscriptionsEntitlements } from '@acme/subscriptions';

// @acme/env ADR 0001
export const entitlements = createSubscriptionsEntitlements(
  toPlanIds(billingEnv),
);
