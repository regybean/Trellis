import { index } from 'drizzle-orm/pg-core';
import { z } from 'zod';

import { chatSchema } from './folder-schema';

export const RecordedSource = z.object({
  id: z.uuid(),
  name: z.string(),
});

export type RecordedSource = z.infer<typeof RecordedSource>;

export const RecordedSources = z.array(RecordedSource);
export type RecordedSources = z.infer<typeof RecordedSources>;

export const messageDataSource = chatSchema.table(
  'message_data_source',
  (t) => ({
    messageId: t.text('message_id').primaryKey(),
    threadId: t.text('thread_id').notNull(),
    ownerId: t.text('owner_id').notNull(),
    sources: t.jsonb('sources').$type<RecordedSources>().notNull(),
    createdAt: t
      .timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  }),
  (t) => [
    index('message_data_source_thread_created_idx').on(t.threadId, t.createdAt),
  ],
);

export const selectMessageSourcesSchema = z.object({
  messageId: z.string(),
  sources: RecordedSources,
});

export type MessageSources = z.infer<typeof selectMessageSourcesSchema>;

export const MessageSourcesRequest = z.object({ conversationId: z.uuid() });
