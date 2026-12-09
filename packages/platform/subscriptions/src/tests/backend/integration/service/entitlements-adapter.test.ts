import { beforeEach, describe, expect, it } from 'vitest';

import { flushTestDb } from '@acme/redis/testing';

import { createSubscriptionsEntitlements } from '../../../../entitlements-adapter';

const subscriptionsEntitlements = createSubscriptionsEntitlements({
  standardPlanId: 'price_standard_test',
  proPlanId: 'price_pro_test',
});

const USER = 'user_adapter_refund';

beforeEach(async () => {
  await flushTestDb();
});

describe('subscriptionsEntitlements.refund', () => {
  it('delegates to the Redis-backed credit ledger, inverting a consume', async () => {
    const { tier, credits: initial } =
      await subscriptionsEntitlements.resolve(USER);

    await subscriptionsEntitlements.consume(USER, tier, 10);
    await subscriptionsEntitlements.refund(USER, tier, 4);

    const { credits: after } = await subscriptionsEntitlements.resolve(USER);
    expect(after.remaining).toBe(initial.remaining - 6);
  });

  it('credits the balance back by the exact amount', async () => {
    const { tier, credits: initial } =
      await subscriptionsEntitlements.resolve(USER);

    await subscriptionsEntitlements.refund(USER, tier, 7);

    const { credits: after } = await subscriptionsEntitlements.resolve(USER);
    expect(after.remaining).toBe(initial.remaining + 7);
  });
});
