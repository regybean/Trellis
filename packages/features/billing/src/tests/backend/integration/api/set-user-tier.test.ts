// See ../../../../../docs/adr/0001-localstripe-dev-billing.md

import { beforeAll, describe, expect, it } from 'vitest';

import {
  getStripeCustomerId,
  getSubscriptionType,
  getUserSubscriptionFromRedis,
} from '@acme/subscriptions';

import type { TestContextOptions } from '../../utils/test-context';
import { appRouter } from '../../../../api/root';
import { getStripe } from '../../../../api/services/stripe-client';
import { env, toPlanIds } from '../../../../env';
import { seedLocalstripePlans } from '../../../../testing';
import { createTestUserId } from '../../utils/fixtures';
import { createTestContext } from '../../utils/test-context';

const planIds = toPlanIds(env);

function createAdminCaller(opts?: Partial<TestContextOptions>) {
  const ctx = createTestContext({
    userId: createTestUserId('admin'),
    role: 'admin',
    tier: 'Basic',
    credits: { remaining: 250, limit: 250, resetAt: Date.now() },
    ...opts,
  });
  return appRouter.createCaller(ctx);
}

beforeAll(async () => {
  await seedLocalstripePlans(getStripe(), planIds);
});

describe('account.setUserTier against localstripe', () => {
  it('grants Standard as an active subscription on the Standard product', async () => {
    const userId = createTestUserId('target');

    const result = await createAdminCaller().account.setUserTier({
      userId,
      email: 'target@example.com',
      tier: 'Standard',
      productId: planIds.standardPlanId,
    });

    expect(result.status).toBe('active');

    const cached = await getUserSubscriptionFromRedis(userId);
    expect(cached.status).toBe('active');
    expect(getSubscriptionType(cached, planIds)).toBe('Standard');
  });

  it('grants Pro on the Pro product', async () => {
    const userId = createTestUserId('target');

    const result = await createAdminCaller().account.setUserTier({
      userId,
      email: 'target@example.com',
      tier: 'Pro',
      productId: planIds.proPlanId,
    });

    expect(result.status).toBe('active');

    const cached = await getUserSubscriptionFromRedis(userId);
    expect(getSubscriptionType(cached, planIds)).toBe('Pro');
  });

  it('cancels the subscription when dropped back to Basic', async () => {
    const userId = createTestUserId('target');
    const caller = createAdminCaller();

    await caller.account.setUserTier({
      userId,
      email: 'target@example.com',
      tier: 'Pro',
      productId: planIds.proPlanId,
    });

    const result = await caller.account.setUserTier({
      userId,
      email: 'target@example.com',
      tier: 'Basic',
    });

    expect(result.status).not.toBe('active');
    expect(
      getSubscriptionType(await getUserSubscriptionFromRedis(userId), planIds),
    ).toBe('Basic');
  });

  it('caches the new subscription, not the predecessor it cancelled', async () => {
    const userId = createTestUserId('target');
    const caller = createAdminCaller();

    await caller.account.setUserTier({
      userId,
      email: 'target@example.com',
      tier: 'Standard',
      productId: planIds.standardPlanId,
    });
    const regrant = await caller.account.setUserTier({
      userId,
      email: 'target@example.com',
      tier: 'Pro',
      productId: planIds.proPlanId,
    });

    const customerId = await getStripeCustomerId(userId);
    const active = await getStripe().subscriptions.list({
      customer: String(customerId),
      status: 'active',
      limit: 100,
    });
    expect(active.data).toHaveLength(1);
    expect(active.data[0]?.items.data[0]?.plan.product).toBe(planIds.proPlanId);

    expect(regrant.status).toBe('active');
    expect(
      getSubscriptionType(await getUserSubscriptionFromRedis(userId), planIds),
    ).toBe('Pro');
  });

  it('rejects an invalid email before touching Stripe', async () => {
    await expect(
      createAdminCaller().account.setUserTier({
        userId: createTestUserId('target'),
        email: 'not-an-email',
        tier: 'Standard',
        productId: planIds.standardPlanId,
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('refuses a paid tier with no product to put it on', async () => {
    await expect(
      createAdminCaller().account.setUserTier({
        userId: createTestUserId('target'),
        email: 'target@example.com',
        tier: 'Standard',
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});
