import { tracked, TRPCError } from '@trpc/server';
import { z } from 'zod';

import type { SubscriptionTier } from '@acme/entitlements';
import { logger } from '@acme/logger';
import { ownedDataSources } from '@acme/rag/server';
import { HEAD_CURSOR } from '@acme/redis';

import { env } from '../../env';
import {
  DeleteChatRequest,
  InflightTurnRequest,
  ReconcileTurnRequest,
  selectChatSchema,
  selectConversationSummarySchema,
  SendChatRequest,
  StopChatRequest,
  StreamReaderRequest,
} from '../schemas/chat-schema';
import { SetFolderRequest } from '../schemas/folder-schema';
import {
  selectMessageSchema,
  uiMessageSchema,
} from '../schemas/message-schema';
import {
  createConversation,
  deleteConversation,
  getConversationUnchecked,
  listConversations,
  listConversationsForUser,
  recallMessages,
  setThreadFolder,
  toConversation,
  toConversationSummary,
  toMessages,
} from '../services/chat-memory';
import { chatStream, coalesce, isTerminalEvent } from '../services/chat-stream';
import {
  abortTurn,
  beginTurn,
  readInflightTurn,
  reconcileTurn,
} from '../services/chat-turn-lifecycle';
import {
  adminProcedure,
  createTRPCRouter,
  existingConversationProcedure,
  ownedConversationByIdProcedure,
  ownedConversationProcedure,
  protectedProcedure,
} from '../trpc';
import { dataSourcesRouter } from './data-sources';
import { assertFolderOwned, foldersRouter } from './folders';

async function validateSourceSelection(userId: string, selected: string[]) {
  const validated = await ownedDataSources({
    ownerId: userId,
    dataSourceIds: selected,
  });

  if (validated.length !== new Set(selected).size) {
    logger.info(
      { userId, requested: selected.length, validated: validated.length },
      'chat.send: dropped unowned or unknown data sources',
    );
  }

  return validated.map(({ id, name }) => ({ id, name }));
}

export const chatRouter = createTRPCRouter({
  // See ../../../docs/adr/0002-mastra-memory-owns-conversation-persistence.md
  stream: ownedConversationByIdProcedure
    .input(StreamReaderRequest)
    .subscription(async function* ({ ctx, input, signal }) {
      const { conversationId, lastEventId } = input;
      logger.info(
        { userId: ctx.session.user.id, conversationId, lastEventId },
        'chat.stream: reader attached',
      );

      for await (const { id, event } of chatStream(conversationId).tail(
        lastEventId ?? HEAD_CURSOR,
        {
          pollMinMs: env.POLL_INTERVAL_MS,
          pollMaxMs: env.POLL_INTERVAL_MS,
          signal,
          keepGoing: async () =>
            (await readInflightTurn(conversationId)) !== null,
          transform: coalesce,
        },
      )) {
        yield tracked(id, event);
        if (isTerminalEvent(event)) break;
      }
    }),

  // See ../../../docs/adr/0006-credits-metered-in-the-turn-control-plane.md
  send: ownedConversationByIdProcedure
    .input(SendChatRequest)
    .mutation(async ({ ctx, input }) => {
      const { id: userId } = ctx.session.user;
      const { conversationId, turnId, query } = input;

      const { tier, credits } = await ctx.entitlements.resolve(userId);

      const dataSources = await validateSourceSelection(
        userId,
        input.dataSourceIds,
      );

      try {
        const outcome = await beginTurn({
          conversationId,
          turnId,
          userId,
          tier,
          query,
          dataSources,
          conversationExists: ctx.conversation != null,
          consume: async () => {
            if (credits.remaining < env.CREDITS_PER_TURN) {
              throw new TRPCError({
                code: 'TOO_MANY_REQUESTS',
                message: 'Insufficient credits',
              });
            }
            await ctx.entitlements.consume(userId, tier, env.CREDITS_PER_TURN);
          },
        });

        if (outcome.status === 'alreadyInflight') {
          logger.info(
            { userId, conversationId },
            'chat.send: Turn already in-flight, caller re-attaches',
          );
          return { status: 'alreadyInflight' as const };
        }

        logger.info({ userId, conversationId, turnId }, 'chat.send: accepted');
        return { status: 'accepted' as const, turnId };
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        logger.error(
          { error, userId, conversationId, turnId },
          'chat.send failed',
        );
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to start chat generation',
          cause: error,
        });
      }
    }),

  stop: ownedConversationByIdProcedure
    .input(StopChatRequest)
    .mutation(async ({ ctx, input }) => {
      const { conversationId } = input;
      const turnId = await readInflightTurn(conversationId);
      if (!turnId) {
        return { status: 'notInflight' as const };
      }
      await abortTurn({ conversationId, turnId });
      logger.info(
        { userId: ctx.session.user.id, conversationId, turnId },
        'chat.stop: abort published',
      );
      return { status: 'stopped' as const, turnId };
    }),

  reconcileTurn: ownedConversationByIdProcedure
    .input(ReconcileTurnRequest)
    .mutation(async ({ ctx, input }) => {
      const { conversationId, turnId } = input;
      const userId = ctx.session.user.id;
      const { tier } = await ctx.entitlements.resolve(userId);
      const { refunded } = await reconcileTurn(
        (uid: string, creditTier: SubscriptionTier, amount: number) =>
          ctx.entitlements.refund(uid, creditTier, amount),
        userId,
        tier,
        { conversationId, turnId },
      );
      logger.info(
        { userId, conversationId, turnId, refunded },
        'chat.reconcileTurn: cleaned up',
      );
      return { refunded };
    }),

  inflightTurn: ownedConversationByIdProcedure
    .input(InflightTurnRequest)
    .query(async ({ input }) => {
      const turnId = await readInflightTurn(input.conversationId);
      return { turnId };
    }),

  create: ownedConversationProcedure
    .input(z.object({ sessionId: z.uuid() }))
    .mutation(async ({ ctx, input }) => {
      const { id: userId } = ctx.session.user;

      try {
        logger.info(
          { userId, sessionId: input.sessionId },
          'Creating chat session',
        );

        const thread =
          ctx.conversation ??
          (await createConversation(input.sessionId, userId));

        return selectChatSchema.parse(toConversation(thread));
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        logger.error(
          { error, userId, sessionId: input.sessionId },
          'Failed to create chat session',
        );
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to create chat session',
          cause: error,
        });
      }
    }),

  get: ownedConversationProcedure
    .input(z.object({ sessionId: z.uuid() }))
    .output(z.array(uiMessageSchema))
    .query(async ({ ctx, input }) => {
      const { id: userId } = ctx.session.user;

      if (!ctx.conversation) return [];

      try {
        logger.info(
          { userId, sessionId: input.sessionId },
          'Fetching chat from memory',
        );

        const dbMessages = await recallMessages(input.sessionId, userId);
        const rendered = toMessages(dbMessages, input.sessionId);

        return rendered.map((msg) => selectMessageSchema.parse(msg));
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        logger.error(
          { error, userId, sessionId: input.sessionId },
          'Failed to fetch messages',
        );
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to fetch messages from memory',
          cause: error,
        });
      }
    }),

  delete: existingConversationProcedure
    .input(DeleteChatRequest)
    .mutation(async ({ ctx, input }) => {
      const { id: userId } = ctx.session.user;

      try {
        logger.info(
          { userId, sessionId: input.sessionId },
          'Deleting chat session',
        );

        await deleteConversation(input.sessionId);

        return toConversation(ctx.conversation);
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        logger.error(
          { error, userId, sessionId: input.sessionId },
          'Failed to delete chat session',
        );
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to delete chat session from memory',
          cause: error,
        });
      }
    }),

  list: protectedProcedure.query(async ({ ctx }) => {
    const { id: userId } = ctx.session.user;

    try {
      const threads = await listConversationsForUser(userId);

      return threads.map((thread) =>
        selectConversationSummarySchema.parse(toConversationSummary(thread)),
      );
    } catch (error) {
      logger.error({ error, userId }, 'Failed to list conversations');
      throw new TRPCError({
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Failed to list conversations',
        cause: error,
      });
    }
  }),

  setFolder: existingConversationProcedure
    .input(SetFolderRequest)
    .mutation(async ({ ctx, input }) => {
      const { id: userId } = ctx.session.user;

      if (input.folderId) {
        await assertFolderOwned(input.folderId, userId);
      }

      try {
        await setThreadFolder(ctx.conversation, input.folderId);
        return { sessionId: input.sessionId, folderId: input.folderId };
      } catch (error) {
        logger.error(
          { error, userId, sessionId: input.sessionId },
          'Failed to set conversation folder',
        );
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to set conversation folder',
          cause: error,
        });
      }
    }),

  folders: foldersRouter,

  dataSources: dataSourcesRouter,

  adminGet: adminProcedure
    .input(z.object({ sessionId: z.uuid() }))
    .query(async ({ ctx, input }) => {
      try {
        logger.info(
          { adminId: ctx.session.user.id, sessionId: input.sessionId },
          'Admin fetching chat',
        );

        const thread = await getConversationUnchecked(input.sessionId);
        if (!thread) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Chat session not found',
          });
        }

        return toConversation(thread);
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        logger.error(
          { error, adminId: ctx.session.user.id, sessionId: input.sessionId },
          'Admin failed to fetch chat',
        );
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to fetch chat from memory',
          cause: error,
        });
      }
    }),

  adminList: adminProcedure
    .input(z.object({ userId: z.string() }))
    .query(async ({ ctx, input }) => {
      try {
        logger.info(
          { adminId: ctx.session.user.id, targetUserId: input.userId },
          'Admin fetching chats for user',
        );

        const threads = await listConversations(input.userId);

        return threads.map((thread) => toConversation(thread));
      } catch (error) {
        logger.error(
          { error, adminId: ctx.session.user.id, targetUserId: input.userId },
          'Admin failed to fetch chats for user',
        );
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to fetch chats from memory',
          cause: error,
        });
      }
    }),
});
