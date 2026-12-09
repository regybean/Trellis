import { dataSourcesRouter } from './routers/data-sources';
import { documentsRouter } from './routers/documents';
import { createCallerFactory, createTRPCRouter } from './trpc';

export const appRouter = createTRPCRouter({
  dataSources: dataSourcesRouter,
  documents: documentsRouter,
});

export type AppRouter = typeof appRouter;

export const createCaller = createCallerFactory(appRouter);
