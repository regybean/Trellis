import { initTRPC } from '@trpc/server';

import type { BaseContext } from '@acme/trpc';
import { createDb } from '@acme/db';
import { instrumentDrizzleClient } from '@acme/telemetry';
import {
  requirePrincipal,
  trpcConfig,
  withProcedureSpan,
  withTimingLog,
} from '@acme/trpc';

export type FeedbackContext = BaseContext;

export const db = createDb();

instrumentDrizzleClient(db, { dbSystem: 'postgresql' });

const t = initTRPC.context<FeedbackContext>().create(trpcConfig);

const telemetry = t.middleware(({ next, path, type, ctx }) =>
  withProcedureSpan({ path, type, userId: ctx.session.user?.id }, next),
);
const timing = t.middleware(({ next, path }) => withTimingLog(path, next));
const authed = t.middleware(({ next, ctx }) =>
  next({ ctx: { session: { user: requirePrincipal(ctx.session) } } }),
);

export const createTRPCRouter = t.router;
export const createCallerFactory = t.createCallerFactory;
const publicProcedure = t.procedure.use(telemetry).use(timing);
export const protectedProcedure = publicProcedure.use(authed);
