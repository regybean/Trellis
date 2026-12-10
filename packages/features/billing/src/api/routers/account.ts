import { TRPCError } from '@trpc/server';
import { z } from 'zod/v4';

import {
  credits,
  getStripeCustomerId,
  getUserSubscriptionFromRedis,
} from '@acme/subscriptions';

import { billingError, BillingErrorCode } from '../../utils/stripe-errors';
import {
  GetUserRateLimitStatusRequest,
  GetUserSubscriptionRequest,
  GetUserSubscriptionResponse,
  MaxOutRateLimitRequest,
  OverrideExpiryRequest,
  ResetRateLimitRequest,
  SetUserTierRequest,
} from '../schemas/account';
import {
  createCheckoutSession,
  createDashboardSession,
  findOrCreateCustomer,
  getProductWithPrice,
} from '../services/stripe-checkout';
import { setUserTier } from '../services/stripe-dev';
import {
  adminProcedure,
  createTRPCRouter,
  protectedProcedure,
  requireTier,
} from '../trpc';

const CheckoutRequest = z.object({
  productId: z.string(),
});

function requireOrigin(origin: string | undefined): string {
  if (!origin) {
    throw billingError(
      BillingErrorCode.MissingOrigin,
      'INTERNAL_SERVER_ERROR',
      'Checkout requires the app origin to be threaded into the tRPC context',
    );
  }
  return origin;
}

export const accountRouter = createTRPCRouter({
  createCheckoutSession: protectedProcedure
    .input(CheckoutRequest)
    .mutation(async ({ input, ctx }) => {
      const { id: userId, email } = ctx.session.user;

      if (!email) {
        throw billingError(
          BillingErrorCode.NoEmail,
          'BAD_REQUEST',
          'User has no email address to open a Stripe customer against',
        );
      }

      const { defaultPriceId, productId } = await getProductWithPrice(
        input.productId,
      );

      const { customer, isExisting } = await findOrCreateCustomer(
        email,
        userId,
      );

      const session = await createCheckoutSession(
        customer,
        defaultPriceId,
        productId,
        requireOrigin(ctx.origin),
      );

      return {
        checkoutTimestamp: session.created,
        customerId: customer.id,
        customerEmail: customer.email,
        isReturningCustomer: isExisting,
        sessionId: session.id,
        checkoutUrl: session.url,
      };
    }),

  createDashboardSession: protectedProcedure.mutation(async ({ ctx }) => {
    const { id: userId, email } = ctx.session.user;

    if (!email) {
      throw billingError(
        BillingErrorCode.NoEmail,
        'BAD_REQUEST',
        'User has no email address to open a Stripe customer against',
      );
    }

    const stripeCustomerId = await getStripeCustomerId(userId);
    if (!stripeCustomerId) {
      throw billingError(
        BillingErrorCode.NoCustomer,
        'BAD_REQUEST',
        'No existing Stripe customer found',
      );
    }

    const result = await createDashboardSession(
      stripeCustomerId,
      requireOrigin(ctx.origin),
    );

    return {
      success: true,
      billingPortalUrl: result.billingPortalUrl,
      message: 'Redirecting to Stripe dashboard for subscription management',
    };
  }),

  getSubscriptionDetails: protectedProcedure.query(async ({ ctx }) => {
    const { subscription, tier } = await ctx.entitlements.resolve(
      ctx.session.user.id,
    );

    if (subscription.status === 'none') {
      return {
        subscription: tier,
        currentPeriodEnd: null,
        currentPeriodStart: null,
        cancelAtPeriodEnd: false,
        status: 'none' as const,
      };
    }

    return {
      subscription: tier,
      currentPeriodEnd: subscription.currentPeriodEnd,
      currentPeriodStart: subscription.currentPeriodStart,
      cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
      status: subscription.status,
    };
  }),

  getCreditUsage: protectedProcedure.query(async ({ ctx }) => {
    const { credits } = await ctx.entitlements.resolve(ctx.session.user.id);

    return {
      remaining: credits.remaining,
      limit: credits.limit,
      resetAt: credits.resetAt,
      usagePercentage: Math.round(
        ((credits.limit - credits.remaining) / credits.limit) * 100,
      ),
    };
  }),

  resetUserRateLimit: adminProcedure
    .input(ResetRateLimitRequest)
    .mutation(async ({ input, ctx }) => {
      const { userId } = input;

      try {
        const { subscription, tier } = await ctx.entitlements.resolve(userId);
        const { limit, resetAt } = await credits.reset(
          userId,
          subscription,
          tier,
        );

        return {
          message: `Successfully reset rate limit for user ${userId}`,
          userId,
          newCreditCount: limit,
          tier,
          resetAt,
        };
      } catch (error) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: `Failed to reset rate limit for user ${userId}: ${error instanceof Error ? error.message : 'Unknown error'}`,
        });
      }
    }),

  maxOutUserRateLimit: adminProcedure
    .input(MaxOutRateLimitRequest)
    .mutation(async ({ input, ctx }) => {
      const { userId } = input;

      try {
        const { subscription, tier } = await ctx.entitlements.resolve(userId);
        const { previousLimit, resetAt } = await credits.maxOut(
          userId,
          subscription,
          tier,
        );

        return {
          message: `Successfully maxed out rate limit for user ${userId}`,
          userId,
          newCreditCount: 0,
          previousLimit,
          tier,
          resetAt,
        };
      } catch (error) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: `Failed to max out rate limit for user ${userId}: ${error instanceof Error ? error.message : 'Unknown error'}`,
        });
      }
    }),

  overrideUserRateLimitExpiry: adminProcedure
    .input(OverrideExpiryRequest)
    .mutation(async ({ input, ctx }) => {
      const { userId, expiryTimestamp } = input;

      const { tier } = await ctx.entitlements.resolve(userId);
      const { previousExpiryTimestamp } = await credits.overrideExpiry(
        userId,
        tier,
        expiryTimestamp,
      );

      return {
        message: `Successfully overrode expiry for user ${userId}`,
        userId,
        newExpiryTimestamp: expiryTimestamp,
        previousExpiryTimestamp,
      };
    }),

  getUserRateLimitStatus: adminProcedure
    .input(GetUserRateLimitStatusRequest)
    .query(async ({ input, ctx }) => {
      const { userId } = input;

      const { subscription, tier } = await ctx.entitlements.resolve(userId);
      const { remaining, limit, resetAt, keyExists } = await credits.status(
        userId,
        subscription,
        tier,
      );

      return {
        userId,
        tier,
        remaining,
        limit,
        resetAt,
        keyExists,
      };
    }),

  getUserSubscription: adminProcedure
    .input(GetUserSubscriptionRequest)
    .output(GetUserSubscriptionResponse)
    .query(async ({ input }) => {
      const { userId } = input;

      const subscription = await getUserSubscriptionFromRedis(userId);

      return {
        userId,
        subscription,
      };
    }),

  setUserTier: adminProcedure
    .input(SetUserTierRequest)
    .mutation(async ({ input }) => {
      const { userId, email, tier, productId } = input;

      const subscription = await setUserTier({
        userId,
        email,
        tier,
        productId,
      });

      return {
        message: `Successfully set ${userId} to ${tier}`,
        userId,
        tier,
        status: subscription.status,
      };
    }),

  standardFeature: requireTier('Standard').query(({ ctx }) => {
    return {
      message: 'This feature is available to standard subscribers!',
      subscriptionInfo: ctx.subscription,
    };
  }),

  proFeature: requireTier('Pro').query(({ ctx }) => {
    return {
      message: 'This feature is available to pro subscribers!',
      subscriptionInfo: ctx.subscription,
    };
  }),
});
