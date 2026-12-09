import { and, asc, eq } from 'drizzle-orm';

import { logger } from '@acme/logger';

import type { RecordedSources } from '../schemas/message-source-schema';
import {
  messageDataSource,
  selectMessageSourcesSchema,
} from '../schemas/message-source-schema';
import { db } from '../trpc';

interface RecordTurnSourcesInput {
  messageId: string;
  conversationId: string;
  ownerId: string;
  sources: RecordedSources;
}

export async function recordTurnSources({
  messageId,
  conversationId,
  ownerId,
  sources,
}: RecordTurnSourcesInput) {
  try {
    await db.insert(messageDataSource).values({
      messageId,
      threadId: conversationId,
      ownerId,
      sources,
    });
    logger.debug(
      { conversationId, messageId, sourceCount: sources.length },
      'chat: turn sources recorded',
    );
  } catch (error) {
    logger.error(
      { err: error, conversationId, messageId },
      'chat: failed to record turn sources — the Turn keeps its answer, this Message loses its disclosure',
    );
  }
}

export async function listConversationSources({
  conversationId,
  ownerId,
}: {
  conversationId: string;
  ownerId: string;
}) {
  const rows = await db
    .select({
      messageId: messageDataSource.messageId,
      sources: messageDataSource.sources,
    })
    .from(messageDataSource)
    .where(
      and(
        eq(messageDataSource.threadId, conversationId),
        eq(messageDataSource.ownerId, ownerId),
      ),
    )
    .orderBy(asc(messageDataSource.createdAt));

  return rows.map((row) => selectMessageSourcesSchema.parse(row));
}
