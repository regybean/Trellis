import { mapDataSourceError } from '@acme/rag/ownership-trpc';
import { CreateDataSourceRequest } from '@acme/rag/schema';
import {
  createDataSource,
  listDataSources,
  listDocuments,
} from '@acme/rag/server';

import { MessageSourcesRequest } from '../schemas/message-source-schema';
import { listConversationSources } from '../services/message-sources';
import {
  createTRPCRouter,
  ownedConversationByIdProcedure,
  protectedProcedure,
} from '../trpc';

export const dataSourcesRouter = createTRPCRouter({
  list: protectedProcedure.query(({ ctx }) =>
    listDataSources({ ownerId: ctx.session.user.id }),
  ),

  documentCounts: protectedProcedure.query(async ({ ctx }) => {
    const rows = await listDocuments({ ownerId: ctx.session.user.id });

    const counts = new Map<string, number>();
    for (const row of rows) {
      counts.set(row.dataSourceId, (counts.get(row.dataSourceId) ?? 0) + 1);
    }

    return [...counts].map(([dataSourceId, documentCount]) => ({
      dataSourceId,
      documentCount,
    }));
  }),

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

  records: ownedConversationByIdProcedure
    .input(MessageSourcesRequest)
    .query(({ ctx, input }) =>
      listConversationSources({
        conversationId: input.conversationId,
        ownerId: ctx.session.user.id,
      }),
    ),
});
