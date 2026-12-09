import { TRPCError } from '@trpc/server';
import { and, eq } from 'drizzle-orm';

import { logger } from '@acme/logger';
import { assertOwnedThreadForTRPC } from '@acme/rag/ownership-trpc';
import { mastraMessages } from '@acme/rag/schema';

import {
  insertFeedbackSchema,
  messageFeedback,
  MessageFeedbackRequest,
  selectFeedbackSchema,
  SubmitFeedbackRequest,
} from '../schemas/feedback-schema';
import { createTRPCRouter, db, protectedProcedure } from '../trpc';

export const feedbackRouter = createTRPCRouter({
  forMessage: protectedProcedure
    .input(MessageFeedbackRequest)
    .query(async ({ ctx, input }) => {
      const { id: userId } = ctx.session.user;

      const [row] = await db
        .select()
        .from(messageFeedback)
        .where(
          and(
            eq(messageFeedback.messageId, input.messageId),
            eq(messageFeedback.userId, userId),
          ),
        )
        .limit(1);

      if (!row) return null;
      return selectFeedbackSchema.parse(row);
    }),

  submit: protectedProcedure
    .input(SubmitFeedbackRequest)
    .mutation(async ({ ctx, input }) => {
      const { id: userId } = ctx.session.user;

      const thread = await assertOwnedThreadForTRPC(input.threadId, userId);
      if (!thread) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: 'Conversation not found',
        });
      }

      const [message] = await db
        .select({ id: mastraMessages.id })
        .from(mastraMessages)
        .where(
          and(
            eq(mastraMessages.id, input.messageId),
            eq(mastraMessages.threadId, input.threadId),
          ),
        )
        .limit(1);

      if (!message) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: 'Message not found in this conversation',
        });
      }

      const values = insertFeedbackSchema.parse({
        messageId: input.messageId,
        threadId: input.threadId,
        userId,
        rating: input.rating,
        comment: input.comment ?? null,
      });

      const [saved] = await db
        .insert(messageFeedback)
        .values(values)
        .onConflictDoUpdate({
          target: [messageFeedback.messageId, messageFeedback.userId],
          set: {
            rating: input.rating,
            comment: input.comment ?? null,
            updatedAt: new Date(),
          },
        })
        .returning();

      if (!saved) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to save feedback',
        });
      }

      logger.info(
        { userId, messageId: input.messageId, rating: input.rating },
        'feedback saved',
      );
      return selectFeedbackSchema.parse(saved);
    }),

  remove: protectedProcedure
    .input(MessageFeedbackRequest)
    .mutation(async ({ ctx, input }) => {
      const { id: userId } = ctx.session.user;

      await db
        .delete(messageFeedback)
        .where(
          and(
            eq(messageFeedback.messageId, input.messageId),
            eq(messageFeedback.userId, userId),
          ),
        );

      return { messageId: input.messageId };
    }),
});
