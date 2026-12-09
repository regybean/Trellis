import { env as ragEnv } from '@acme/rag/env';
import { mapDataSourceError } from '@acme/rag/ownership-trpc';
import {
  CreateDataSourceRequest,
  DeleteDataSourceRequest,
  RenameDataSourceRequest,
} from '@acme/rag/schema';
import {
  createDataSource,
  deleteDataSource,
  listDataSources,
  renameDataSource,
} from '@acme/rag/server';

import { createTRPCRouter, protectedProcedure } from '../trpc';

export const dataSourcesRouter = createTRPCRouter({
  list: protectedProcedure.query(({ ctx }) =>
    listDataSources({ ownerId: ctx.session.user.id }),
  ),

  limits: protectedProcedure.query(() => ({
    maxDataSourcesPerUser: ragEnv.MAX_DATA_SOURCES_PER_USER,
    maxDocumentsPerDataSource: ragEnv.MAX_DOCUMENTS_PER_DATA_SOURCE,
  })),

  create: protectedProcedure
    .input(CreateDataSourceRequest)
    .mutation(async ({ ctx, input }) => {
      try {
        return await createDataSource({
          ownerId: ctx.session.user.id,
          id: input.id,
          name: input.name,
        });
      } catch (error) {
        mapDataSourceError(error);
      }
    }),

  rename: protectedProcedure
    .input(RenameDataSourceRequest)
    .mutation(async ({ ctx, input }) => {
      try {
        return await renameDataSource({
          ownerId: ctx.session.user.id,
          id: input.id,
          name: input.name,
        });
      } catch (error) {
        mapDataSourceError(error);
      }
    }),

  delete: protectedProcedure
    .input(DeleteDataSourceRequest)
    .mutation(async ({ ctx, input }) => {
      try {
        return await deleteDataSource({
          ownerId: ctx.session.user.id,
          id: input.id,
        });
      } catch (error) {
        mapDataSourceError(error);
      }
    }),
});
