/* eslint-disable @typescript-eslint/no-unsafe-assignment */

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as StripeCheckout from '../../../../api/services/stripe-checkout';
import type { TestContextOptions } from '../../utils/test-context';
import { appRouter } from '../../../../api/root';
import { getStripe } from '../../../../api/services/stripe-client';
import { env, toPlanIds } from '../../../../env';
import { seedLocalstripePlans } from '../../../../testing';
import { BillingErrorCode } from '../../../../utils/stripe-errors';
import {
  createTestSubscription,
  createTestUserId,
  setupTestStripeCustomer,
} from '../../utils/fixtures';
import { cleanupTestData, createTestContext } from '../../utils/test-context';

// See ../../../../../docs/adr/0001-localstripe-dev-billing.md
vi.mock('../../../../api/services/stripe-checkout', async (importOriginal) => ({
  ...(await importOriginal<typeof StripeCheckout>()),
  createCheckoutSession: vi.fn().mockResolvedValue({
    id: 'cs_12345',
    url: 'https://checkout.stripe.com/test',
    created: 1_234_567_890,
  }),
  createDashboardSession: vi.fn().mockResolvedValue({
    billingPortalUrl: 'https://billing.stripe.com/test',
  }),
}));

const planIds = toPlanIds(env);

function createCaller(opts: TestContextOptions) {
  const ctx = createTestContext(opts);
  return appRouter.createCaller(ctx);
}

const adminCaller = () =>
  createCaller({
    userId: createTestUserId('admin'),
    role: 'admin',
    tier: 'Basic',
    credits: { remaining: 250, limit: 250, resetAt: Date.now() },
  });

const subscriberCaller = (userId: string) =>
  createCaller({
    userId,
    role: 'user',
    tier: 'Basic',
    credits: { remaining: 250, limit: 250, resetAt: Date.now() },
  });

beforeAll(async () => {
  await seedLocalstripePlans(getStripe(), planIds);
});

describe('accountRouter', () => {
  beforeEach(async () => {
    await cleanupTestData();
  });

  describe('middleware (tested once)', () => {
    describe('adminProcedure authorization', () => {
      it('rejects non-admin users', async () => {
        const caller = createCaller({
          userId: createTestUserId(),
          role: 'user',
          tier: 'Basic',
          credits: { remaining: 250, limit: 250, resetAt: Date.now() },
        });

        await expect(
          caller.account.resetUserRateLimit({
            userId: createTestUserId('target'),
          }),
        ).rejects.toMatchObject({
          code: 'UNAUTHORIZED',
        });
      });

      it('allows admin users', async () => {
        const targetUserId = createTestUserId('target');
        const adminUserId = createTestUserId('admin');

        await setupTestStripeCustomer(targetUserId);

        const caller = createCaller({
          userId: adminUserId,
          role: 'admin',
          tier: 'Basic',
          credits: { remaining: 250, limit: 250, resetAt: Date.now() },
        });

        const result = await caller.account.resetUserRateLimit({
          userId: targetUserId,
        });

        expect(result).toMatchObject({
          userId: targetUserId,
          message: expect.stringContaining('Successfully reset'),
        });
      });
    });

    describe("requireTier('Standard')", () => {
      it('rejects users without subscription', async () => {
        const userId = createTestUserId();
        await setupTestStripeCustomer(userId);

        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Basic',
          credits: { remaining: 250, limit: 250, resetAt: Date.now() },
        });

        await expect(caller.account.standardFeature()).rejects.toMatchObject({
          code: 'FORBIDDEN',
        });
      });
    });

    describe("requireTier('Pro')", () => {
      it('rejects users without Pro subscription', async () => {
        const userId = createTestUserId();
        await setupTestStripeCustomer(userId);

        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Standard',
          credits: { remaining: 250, limit: 250, resetAt: Date.now() },
        });

        await expect(caller.account.proFeature()).rejects.toMatchObject({
          code: 'FORBIDDEN',
        });
      });
    });
  });

  describe('createCheckoutSession', () => {
    it('opens a Stripe customer and resolves the product for a new subscriber', async () => {
      const userId = createTestUserId();

      const result = await subscriberCaller(
        userId,
      ).account.createCheckoutSession({ productId: planIds.standardPlanId });

      expect(result.customerId).toMatch(/^cus_/);
      expect(result.isReturningCustomer).toBe(false);
      expect(
        await getStripe().customers.retrieve(result.customerId),
      ).toMatchObject({ id: result.customerId, metadata: { userId } });

      expect(result).toMatchObject({
        sessionId: 'cs_12345',
        checkoutUrl: 'https://checkout.stripe.com/test',
      });
    });

    it('reuses the customer it already opened on a second checkout', async () => {
      const userId = createTestUserId();
      const caller = subscriberCaller(userId);

      const first = await caller.account.createCheckoutSession({
        productId: planIds.standardPlanId,
      });
      const second = await caller.account.createCheckoutSession({
        productId: planIds.standardPlanId,
      });

      expect(second.customerId).toBe(first.customerId);
      expect(second.isReturningCustomer).toBe(true);
    });

    // See ../../../../../docs/adr/0001-localstripe-dev-billing.md
    it('resolves the price from the legacy plan when the product has no default_price', async () => {
      const product = await getStripe().products.retrieve(planIds.proPlanId);
      expect(product.default_price).toBeUndefined();

      const result = await subscriberCaller(
        createTestUserId(),
      ).account.createCheckoutSession({ productId: planIds.proPlanId });

      expect(result.sessionId).toBe('cs_12345');
    });

    it('rejects a product that does not exist in Stripe', async () => {
      await expect(
        subscriberCaller(createTestUserId()).account.createCheckoutSession({
          productId: 'prod_not_seeded',
        }),
      ).rejects.toMatchObject({
        code: 'INTERNAL_SERVER_ERROR',
        message: BillingErrorCode.StripeUnavailable,
      });
    });

    it('rejects a customer who already has an active subscription', async () => {
      const userId = createTestUserId();

      await adminCaller().account.setUserTier({
        userId,
        email: 'test@example.com',
        tier: 'Pro',
        productId: planIds.proPlanId,
      });

      await expect(
        subscriberCaller(userId).account.createCheckoutSession({
          productId: planIds.standardPlanId,
        }),
      ).rejects.toMatchObject({
        code: 'BAD_REQUEST',
        message: BillingErrorCode.ActiveSubscription,
      });
    });
  });

  describe('createDashboardSession', () => {
    it('creates billing portal session for user with Stripe customer', async () => {
      const userId = createTestUserId();
      await setupTestStripeCustomer(userId);

      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: { remaining: 250, limit: 250, resetAt: Date.now() },
      });

      const result = await caller.account.createDashboardSession();

      expect(result).toMatchObject({
        success: true,
        billingPortalUrl: 'https://billing.stripe.com/test',
      });
    });

    it('rejects user without Stripe customer ID', async () => {
      const userId = createTestUserId();

      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: { remaining: 250, limit: 250, resetAt: Date.now() },
      });

      await expect(
        caller.account.createDashboardSession(),
      ).rejects.toMatchObject({
        code: 'BAD_REQUEST',
        message: BillingErrorCode.NoCustomer,
      });
    });
  });

  describe('getSubscriptionDetails', () => {
    it('returns none status for user without subscription', async () => {
      const caller = createCaller({
        userId: createTestUserId(),
        role: 'user',
        tier: 'Basic',
        credits: { remaining: 250, limit: 250, resetAt: Date.now() },
      });

      const result = await caller.account.getSubscriptionDetails();

      expect(result).toMatchObject({
        subscription: 'Basic',
        status: 'none',
        currentPeriodEnd: null,
        currentPeriodStart: null,
        cancelAtPeriodEnd: false,
      });
    });

    it('returns active subscription details', async () => {
      const periodStart = Math.floor(Date.now() / 1000);
      const periodEnd = periodStart + 86_400 * 30;

      const caller = createCaller({
        userId: createTestUserId(),
        role: 'user',
        tier: 'Pro',
        credits: { remaining: 250, limit: 250, resetAt: Date.now() },
      });

      const result = await caller.account.getSubscriptionDetails();

      expect(result).toMatchObject({
        subscription: 'Pro',
        status: 'active',
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
      });
    });
  });

  describe('getCreditUsage', () => {
    it('returns token usage for user', async () => {
      const resetAt = Math.floor(Date.now() / 1000) + 86_400 * 30;

      const caller = createCaller({
        userId: createTestUserId(),
        role: 'user',
        tier: 'Basic',
        credits: { remaining: 50, limit: 250, resetAt },
      });

      const result = await caller.account.getCreditUsage();

      expect(result).toMatchObject({
        remaining: 50,
        limit: 250,
        resetAt,
        usagePercentage: 80,
      });
    });

    it('calculates correct usage percentage with no usage', async () => {
      const caller = createCaller({
        userId: createTestUserId(),
        role: 'user',
        tier: 'Basic',
        credits: { remaining: 250, limit: 250, resetAt: Date.now() },
      });

      const result = await caller.account.getCreditUsage();

      expect(result.usagePercentage).toBe(0);
    });

    it('calculates correct usage percentage when fully used', async () => {
      const caller = createCaller({
        userId: createTestUserId(),
        role: 'user',
        tier: 'Basic',
        credits: { remaining: 0, limit: 250, resetAt: Date.now() },
      });

      const result = await caller.account.getCreditUsage();

      expect(result.usagePercentage).toBe(100);
    });
  });

  describe('getUserRateLimitStatus', () => {
    it('returns rate limit status for target user', async () => {
      const targetUserId = createTestUserId('target');
      const adminUserId = createTestUserId('admin');

      await setupTestStripeCustomer(targetUserId);

      const caller = createCaller({
        userId: adminUserId,
        role: 'admin',
        tier: 'Basic',
        credits: { remaining: 250, limit: 250, resetAt: Date.now() },
      });

      const result = await caller.account.getUserRateLimitStatus({
        userId: targetUserId,
      });

      expect(result).toMatchObject({
        userId: targetUserId,
        tier: 'Basic',
        remaining: expect.any(Number),
        limit: expect.any(Number),
      });
    });
  });

  describe('getUserSubscription', () => {
    it('returns subscription details for target user', async () => {
      const targetUserId = createTestUserId('target');
      const adminUserId = createTestUserId('admin');

      await setupTestStripeCustomer(targetUserId);

      const caller = createCaller({
        userId: adminUserId,
        role: 'admin',
        tier: 'Basic',
        credits: { remaining: 250, limit: 250, resetAt: Date.now() },
      });

      const result = await caller.account.getUserSubscription({
        userId: targetUserId,
      });

      expect(result).toMatchObject({
        userId: targetUserId,
        subscription: expect.objectContaining({
          status: expect.any(String),
        }),
      });
    });
  });

  describe('resetUserRateLimit', () => {
    it('resets rate limit for target user', async () => {
      const targetUserId = createTestUserId('target');
      const adminUserId = createTestUserId('admin');

      await setupTestStripeCustomer(targetUserId);

      const caller = createCaller({
        userId: adminUserId,
        role: 'admin',
        tier: 'Basic',
        credits: { remaining: 250, limit: 250, resetAt: Date.now() },
      });

      const result = await caller.account.resetUserRateLimit({
        userId: targetUserId,
      });

      expect(result).toMatchObject({
        userId: targetUserId,
        newCreditCount: 250,
        tier: 'Basic',
        message: expect.stringContaining('Successfully reset'),
      });
    });
  });

  describe('maxOutUserRateLimit', () => {
    it('exhausts rate limit for target user', async () => {
      const targetUserId = createTestUserId('target');
      const adminUserId = createTestUserId('admin');

      await setupTestStripeCustomer(targetUserId);

      const caller = createCaller({
        userId: adminUserId,
        role: 'admin',
        tier: 'Basic',
        credits: { remaining: 250, limit: 250, resetAt: Date.now() },
      });

      const result = await caller.account.maxOutUserRateLimit({
        userId: targetUserId,
      });

      expect(result).toMatchObject({
        userId: targetUserId,
        newCreditCount: 0,
        previousLimit: 250,
        tier: 'Basic',
        message: expect.stringContaining('Successfully maxed out'),
      });
    });
  });

  describe('overrideUserRateLimitExpiry', () => {
    it('overrides expiry timestamp for target user', async () => {
      const targetUserId = createTestUserId('target');
      const adminUserId = createTestUserId('admin');
      const newExpiry = Math.floor(Date.now() / 1000) + 86_400 * 60;

      const caller = createCaller({
        userId: adminUserId,
        role: 'admin',
        tier: 'Basic',
        credits: { remaining: 250, limit: 250, resetAt: Date.now() },
      });

      const result = await caller.account.overrideUserRateLimitExpiry({
        userId: targetUserId,
        expiryTimestamp: newExpiry,
      });

      expect(result).toMatchObject({
        userId: targetUserId,
        newExpiryTimestamp: newExpiry,
        message: expect.stringContaining('Successfully overrode expiry'),
      });
    });
  });

  describe('subscription features', () => {
    describe('standardFeature', () => {
      it('allows users with Standard subscription', async () => {
        const userId = createTestUserId();
        await setupTestStripeCustomer(userId);
        await createTestSubscription({
          userId,
          status: 'active',
          tier: 'Standard',
          product: 'prod_standard_12345',
        });

        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Standard',
          credits: { remaining: 250, limit: 250, resetAt: Date.now() },
        });

        const result = await caller.account.standardFeature();

        expect(result).toMatchObject({
          message: expect.stringContaining('standard subscribers'),
        });
      });

      it('allows users with Pro subscription (higher tier inherits)', async () => {
        const userId = createTestUserId();
        await setupTestStripeCustomer(userId);
        await createTestSubscription({
          userId,
          status: 'active',
          tier: 'Pro',
          product: 'prod_pro_12345',
        });

        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Pro',
          credits: { remaining: 250, limit: 250, resetAt: Date.now() },
        });

        const result = await caller.account.standardFeature();

        expect(result).toMatchObject({
          message: expect.stringContaining('standard subscribers'),
        });
      });
    });

    describe('proFeature', () => {
      it('allows users with Pro subscription', async () => {
        const userId = createTestUserId();
        await setupTestStripeCustomer(userId);
        await createTestSubscription({
          userId,
          status: 'active',
          tier: 'Pro',
          product: 'prod_pro_12345',
        });

        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Pro',
          credits: { remaining: 250, limit: 250, resetAt: Date.now() },
        });

        const result = await caller.account.proFeature();

        expect(result).toMatchObject({
          message: expect.stringContaining('pro subscribers'),
        });
      });
    });
  });
});
