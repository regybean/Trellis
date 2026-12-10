import { z } from 'zod';

import { SourceSelection } from '@acme/rag/schema';

export const selectChatSchema = z.object({
  sessionId: z.uuid(),
  userId: z.string(),
  createdAt: z.coerce.date(),
});

export type SelectChatSchema = z.infer<typeof selectChatSchema>;

export const selectConversationSummarySchema = z.object({
  sessionId: z.uuid(),
  title: z.string(),
  updatedAt: z.coerce.date(),
  folderId: z.uuid().nullable(),
});

export type SelectConversationSummary = z.infer<
  typeof selectConversationSummarySchema
>;

export const MAX_MESSAGE_LENGTH = 10_000;

export const DeleteChatRequest = z.object({
  sessionId: z.uuid(),
});

export const SendChatRequest = z.object({
  query: z.string().max(MAX_MESSAGE_LENGTH, 'Message too long'),
  conversationId: z.uuid(),
  turnId: z.uuid(),
  dataSourceIds: SourceSelection,
});

export const StopChatRequest = z.object({
  conversationId: z.uuid(),
});

export const InflightTurnRequest = z.object({
  conversationId: z.uuid(),
});

export const inflightTurnResponseSchema = z.object({
  turnId: z.uuid().nullable(),
});

export const ReconcileTurnRequest = z.object({
  conversationId: z.uuid(),
  turnId: z.uuid(),
});

// Input to the pure `chat.stream` reader. `lastEventId` is populated by tRPC
// from the SSE `Last-Event-ID` header on reconnect (the field name is fixed by
// tRPC v11) — the client never sets it. Absent ⇒ tail from the head of the
// Stream; present ⇒ resume strictly after that Redis Stream entry id.
export const StreamReaderRequest = z.object({
  conversationId: z.uuid(),
  lastEventId: z.string().nullish(),
});

export const streamReaderEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('delta'), chunk: z.string() }),
  z.object({ type: z.literal('done'), messageId: z.string().nullable() }),
  z.object({ type: z.literal('cancelled'), messageId: z.string().nullable() }),
  z.object({ type: z.literal('error') }),
]);

export type StreamReaderEvent = z.infer<typeof streamReaderEventSchema>;
