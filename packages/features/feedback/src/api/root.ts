import { feedbackRouter } from './routers/feedback';
import { createTRPCRouter } from './trpc';

export const appRouter = createTRPCRouter({
  feedback: feedbackRouter,
});

export type AppRouter = typeof appRouter;
