import { pgSchema, unique } from 'drizzle-orm/pg-core';
import { createInsertSchema, createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';

import { env } from '../../env';

// See packages/features/feedback/docs/adr/0001-feedback-references-mastra-ids-without-fk.md

export const feedbackSchema = pgSchema(env.NEXT_PUBLIC_WEBAPP);

export const feedbackRating = feedbackSchema.enum('feedback_rating', [
  'up',
  'down',
]);

export const messageFeedback = feedbackSchema.table(
  'message_feedback',
  (t) => ({
    id: t.uuid('id').primaryKey().defaultRandom(),
    messageId: t.text('message_id').notNull(),
    threadId: t.text('thread_id').notNull(),
    userId: t.text('user_id').notNull(),
    rating: feedbackRating('rating').notNull(),
    comment: t.text('comment'),
    createdAt: t
      .timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: t
      .timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  }),
  (t) => [
    unique('message_feedback_message_user_unique').on(t.messageId, t.userId),
  ],
);

export const selectFeedbackSchema = createSelectSchema(messageFeedback, {
  id: z.uuid(),
  messageId: z.string(),
  threadId: z.string(),
  userId: z.string(),
  rating: z.enum(['up', 'down']),
  comment: z.string().nullable(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});
export type SelectFeedbackSchema = z.infer<typeof selectFeedbackSchema>;

export const insertFeedbackSchema = createInsertSchema(messageFeedback, {
  messageId: z.string().min(1),
  threadId: z.uuid(),
  userId: z.string().min(1),
  rating: z.enum(['up', 'down']),
  comment: z.string().max(2000).nullish(),
}).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertFeedbackSchema = z.infer<typeof insertFeedbackSchema>;

export const SubmitFeedbackRequest = z.object({
  messageId: z.string().min(1, 'Required'),
  threadId: z.uuid(),
  rating: z.enum(['up', 'down']),
  comment: z.string().max(2000, 'Too long').nullish(),
});
export type SubmitFeedbackRequest = z.infer<typeof SubmitFeedbackRequest>;

export const MessageFeedbackRequest = z.object({
  messageId: z.string().min(1, 'Required'),
});
