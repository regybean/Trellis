import { initTRPC, TRPCError } from '@trpc/server';
import { z } from 'zod';

import type { EntitlementsProvider } from '@acme/entitlements';
import type { BaseContext } from '@acme/trpc';
import { createDb } from '@acme/db';
import { assertOwnedThreadForTRPC } from '@acme/rag/ownership-trpc';
import { instrumentDrizzleClient } from '@acme/telemetry';
import {
  requireAdmin,
  requirePrincipal,
  trpcConfig,
  withProcedureSpan,
  withTimingLog,
} from '@acme/trpc';

export const db = createDb();

instrumentDrizzleClient(db, { dbSystem: 'postgresql' });

// See ../../docs/adr/0006-credits-metered-in-the-turn-control-plane.md
export interface ChatContext extends BaseContext {
  entitlements: EntitlementsProvider;
}

const t = initTRPC.context<ChatContext>().create(trpcConfig);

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

const conversationInput = z.object({ sessionId: z.uuid() });

export const ownedConversationProcedure = protectedProcedure.use(
  async ({ ctx, getRawInput, next }) => {
    const { sessionId } = conversationInput.parse(await getRawInput());
    const conversation = await assertOwnedThreadForTRPC(
      sessionId,
      ctx.session.user.id,
    );
    return next({ ctx: { conversation } });
  },
);

export const existingConversationProcedure = protectedProcedure.use(
  async ({ ctx, getRawInput, next }) => {
    const { sessionId } = conversationInput.parse(await getRawInput());
    const conversation = await assertOwnedThreadForTRPC(
      sessionId,
      ctx.session.user.id,
    );
    if (!conversation) {
      throw new TRPCError({
        code: 'NOT_FOUND',
        message: 'Chat session not found',
      });
    }
    return next({ ctx: { conversation } });
  },
);

const conversationIdInput = z.object({ conversationId: z.uuid() });

export const ownedConversationByIdProcedure = protectedProcedure.use(
  async ({ ctx, getRawInput, next }) => {
    const { conversationId } = conversationIdInput.parse(await getRawInput());
    const conversation = await assertOwnedThreadForTRPC(
      conversationId,
      ctx.session.user.id,
    );
    return next({ ctx: { conversation } });
  },
);
