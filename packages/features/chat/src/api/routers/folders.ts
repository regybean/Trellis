import { TRPCError } from '@trpc/server';
import { and, asc, eq } from 'drizzle-orm';

import { logger } from '@acme/logger';

import {
  chatFolder,
  CreateFolderRequest,
  DeleteFolderRequest,
  selectFolderSchema,
} from '../schemas/folder-schema';
import { createTRPCRouter, db, protectedProcedure } from '../trpc';

export async function assertFolderOwned(folderId: string, userId: string) {
  const [folder] = await db
    .select({ id: chatFolder.id })
    .from(chatFolder)
    .where(and(eq(chatFolder.id, folderId), eq(chatFolder.userId, userId)))
    .limit(1);

  if (!folder) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'Folder not found' });
  }
  return folder;
}

export const foldersRouter = createTRPCRouter({
  list: protectedProcedure.query(async ({ ctx }) => {
    const { id: userId } = ctx.session.user;

    const rows = await db
      .select()
      .from(chatFolder)
      .where(eq(chatFolder.userId, userId))
      .orderBy(asc(chatFolder.createdAt));

    return rows.map((row) => selectFolderSchema.parse(row));
  }),

  create: protectedProcedure
    .input(CreateFolderRequest)
    .mutation(async ({ ctx, input }) => {
      const { id: userId } = ctx.session.user;

      const [created] = await db
        .insert(chatFolder)
        .values({ id: input.id, userId, name: input.name })
        .returning();

      if (!created) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to create folder',
        });
      }

      logger.info({ userId, folderId: created.id }, 'folder created');
      return selectFolderSchema.parse(created);
    }),

  delete: protectedProcedure
    .input(DeleteFolderRequest)
    .mutation(async ({ ctx, input }) => {
      const { id: userId } = ctx.session.user;

      await db
        .delete(chatFolder)
        .where(and(eq(chatFolder.id, input.id), eq(chatFolder.userId, userId)));

      logger.info({ userId, folderId: input.id }, 'folder deleted');
      return { id: input.id };
    }),
});
