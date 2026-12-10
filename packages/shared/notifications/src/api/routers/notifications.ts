import { tracked } from '@trpc/server';
import { z } from 'zod';

import { logger } from '@acme/logger';

import { tailNotifications } from '../services/notification-stream';
import { createTRPCRouter, protectedProcedure } from '../trpc';

const streamInput = z.object({ lastEventId: z.string().nullish() });

export const notificationsRouter = createTRPCRouter({
  stream: protectedProcedure.input(streamInput).subscription(async function* ({
    ctx,
    input,
    signal,
  }) {
    const userId = ctx.session.user.id;
    logger.info(
      { userId, lastEventId: input.lastEventId },
      'notifications.stream: reader attached',
    );

    const notifications = await tailNotifications(
      userId,
      input.lastEventId ?? null,
      signal,
    );
    for await (const { id, event } of notifications) {
      yield tracked(id, event);
    }
  }),
});
