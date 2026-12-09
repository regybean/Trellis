// See ../../../../../docs/adr/0001-localstripe-dev-billing.md

import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { flushTestDb } from '@acme/redis/testing';
import {
  getStripeCustomerId,
  getSubscriptionType,
  getUserSubscriptionFromRedis,
  setStripeCustomerId,
} from '@acme/subscriptions';

import { getStripe } from '../../../../api/services/stripe-client';
import { syncStripeDataToKV } from '../../../../api/services/stripe-sync';
import { env, toPlanIds } from '../../../../env';
import { seedLocalstripePlans } from '../../../../testing';
import { createTestUserId } from '../../utils/fixtures';

const planIds = toPlanIds(env);

beforeAll(async () => {
  await seedLocalstripePlans(getStripe(), planIds);
});

beforeEach(async () => {
  await flushTestDb();
});

async function subscribeOnSeededPlan(productId: string) {
  const stripe = getStripe();
  const userId = createTestUserId();

  const customer = await stripe.customers.create({
    email: 'sync@example.com',
    metadata: { userId },
  });
  await setStripeCustomerId(userId, customer.id);

  const pm = await stripe.paymentMethods.attach('pm_card_visa', {
    customer: customer.id,
  });
  await stripe.customers.update(customer.id, {
    invoice_settings: { default_payment_method: pm.id },
  });

  const plans = await stripe.plans.list({ product: productId, limit: 1 });
  const planId = plans.data[0]?.id;
  expect(planId).toBeDefined();

  await stripe.subscriptions.create({
    customer: customer.id,
    items: [{ plan: String(planId) }],
  });

  return { userId, customerId: customer.id, planId: String(planId) };
}

describe('syncStripeDataToKV against localstripe', () => {
  it('receives a subscription item carrying `plan` and no `price`', async () => {
    const { customerId, planId } = await subscribeOnSeededPlan(
      planIds.standardPlanId,
    );

    const subscriptions = await getStripe().subscriptions.list({
      customer: customerId,
      status: 'all',
      limit: 100,
    });
    const item = subscriptions.data[0]?.items.data[0];

    expect(item).toBeDefined();
    expect(item?.price).toBeUndefined();
    expect(item?.plan).toMatchObject({
      id: planId,
      product: planIds.standardPlanId,
    });
  });

  it('caches the plan id as the price id, and the plan product as the product', async () => {
    const { userId, customerId, planId } = await subscribeOnSeededPlan(
      planIds.standardPlanId,
    );

    await syncStripeDataToKV(customerId);

    expect(await getUserSubscriptionFromRedis(userId)).toMatchObject({
      status: 'active',
      priceId: planId,
      product: planIds.standardPlanId,
    });
  });

  it('resolves the tier the plan product maps to', async () => {
    const { userId, customerId } = await subscribeOnSeededPlan(
      planIds.proPlanId,
    );

    await syncStripeDataToKV(customerId);

    expect(
      getSubscriptionType(await getUserSubscriptionFromRedis(userId), planIds),
    ).toBe('Pro');
    expect(await getStripeCustomerId(userId)).toBe(customerId);
  });
});
