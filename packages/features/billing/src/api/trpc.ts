import { trace } from '@opentelemetry/api';
import { initTRPC, TRPCError } from '@trpc/server';

import type {
  EntitlementsProvider,
  SubscriptionTier,
} from '@acme/entitlements';
import type { BaseContext } from '@acme/trpc';
import { isTierAtLeast } from '@acme/entitlements';
import {
  requireAdmin,
  requirePrincipal,
  trpcConfig,
  withProcedureSpan,
  withTimingLog,
} from '@acme/trpc';

export interface BillingContext extends BaseContext {
  entitlements: EntitlementsProvider;
}

const t = initTRPC.context<BillingContext>().create(trpcConfig);

const telemetry = t.middleware(({ next, path, type, ctx }) =>
  withProcedureSpan({ path, type, userId: ctx.session.user?.id }, next),
);
const timing = t.middleware(({ next, path }) => withTimingLog(path, next));
const authed = t.middleware(({ next, ctx }) =>
  next({ ctx: { session: { user: requirePrincipal(ctx.session) } } }),
);
const admin = t.middleware(({ next, ctx }) =>
  next({ ctx: { session: { user: requireAdmin(ctx.session) } } }),
);

export const createTRPCRouter = t.router;
export const createCallerFactory = t.createCallerFactory;
const publicProcedure = t.procedure.use(telemetry).use(timing);
export const protectedProcedure = publicProcedure.use(authed);
export const adminProcedure = publicProcedure.use(admin);

export const requireTier = (minTier: SubscriptionTier) =>
  protectedProcedure.use(async ({ ctx, next }) => {
    const span = trace.getActiveSpan();
    const { subscription, tier } = await ctx.entitlements.resolve(
      ctx.session.user.id,
    );

    span?.setAttributes({
      'subscription.status': subscription.status,
      'subscription.tier': tier,
    });

    if (!isTierAtLeast(tier, minTier)) {
      span?.addEvent('subscription.check.denied', {
        reason: 'insufficient_tier',
        required: minTier,
        actual: tier,
      });
      throw new TRPCError({
        code: 'FORBIDDEN',
        message: `This feature requires the ${minTier} tier or higher.`,
      });
    }

    span?.addEvent('subscription.check.granted', { tier });

    return next({ ctx: { subscription, tier } });
  });
