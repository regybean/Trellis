import { notificationsRouter } from './routers/notifications';
import { createTRPCRouter } from './trpc';

// See packages/shared/notifications/docs/adr/0001-notifications-seam.md
export const appRouter = createTRPCRouter({
  notifications: notificationsRouter,
});

export type AppRouter = typeof appRouter;
