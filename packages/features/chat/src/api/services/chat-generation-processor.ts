import type { EntitlementsProvider } from '@acme/entitlements';
import type { Job } from '@acme/queue';
import { logger } from '@acme/logger';

import type { RecordedSources } from '../schemas/message-source-schema';
import type { GenerationJob } from './chat-queue';
import type { TurnTerminalKind } from './chat-turn-lifecycle';
import { generateThreadTitle, persistAssistantMessage } from './chat-memory';
import { createStreamWriter } from './chat-stream';
import {
  isTurnAborted,
  refundTurnCredits,
  settleTurn,
} from './chat-turn-lifecycle';
import { streamScopedTurn } from './chat-turn-stream';
import { recordTurnSources } from './message-sources';

type StreamWriter = ReturnType<typeof createStreamWriter>;

interface SettleAssistantInput {
  conversationId: string;
  userId: string;
  text: string;
  dataSources: RecordedSources;
}

async function settleAssistantMessage({
  conversationId,
  userId,
  text,
  dataSources,
}: SettleAssistantInput) {
  const messageId = await persistAssistantMessage(conversationId, userId, text);
  await recordTurnSources({
    messageId,
    conversationId,
    ownerId: userId,
    sources: dataSources,
  });
  return messageId;
}

async function handleAbort(writer: StreamWriter, input: SettleAssistantInput) {
  logger.info(
    { conversationId: input.conversationId },
    'generation worker: abort received',
  );

  await writer.cancelled(
    input.text ? await settleAssistantMessage(input) : null,
  );
}

// See ../../../docs/adr/0004-generation-worker-and-queue.md
export function createChatGenerationProcessor(
  entitlements: EntitlementsProvider,
) {
  return async function chatGenerationProcessor(job: Job<GenerationJob>) {
    return runGenerationTurn(entitlements, job);
  };
}

async function runGenerationTurn(
  entitlements: EntitlementsProvider,
  job: Job<GenerationJob>,
) {
  const { conversationId, turnId, userId, tier, query, dataSources } = job.data;
  const writer = createStreamWriter(conversationId);
  let terminal: TurnTerminalKind = 'error';

  logger.info({ conversationId, turnId }, 'generation worker: starting');

  try {
    const result = await streamScopedTurn({
      conversationId,
      userId,
      query,
      dataSourceIds: dataSources.map((source) => source.id),
    });

    let accumulated = '';
    const aborted = () => isTurnAborted({ conversationId, turnId });
    const settleInput = () => ({
      conversationId,
      userId,
      text: accumulated,
      dataSources,
    });

    for await (const chunk of result.textStream) {
      accumulated += chunk;
      await writer.delta(chunk);

      if (await aborted()) {
        await handleAbort(writer, settleInput());
        terminal = 'cancelled';
        return;
      }
    }

    if (await aborted()) {
      await handleAbort(writer, settleInput());
      terminal = 'cancelled';
      return;
    }

    const messageId = await settleAssistantMessage(settleInput());
    await writer.done(messageId);
    terminal = 'done';

    await generateThreadTitle(conversationId, query);

    logger.info({ conversationId, turnId }, 'generation worker: done');
  } catch (error) {
    logger.error(
      { err: error, conversationId, turnId },
      'generation worker: error',
    );

    await writer.error();
    await refundTurnCredits(
      (uid, creditTier, amount) => entitlements.refund(uid, creditTier, amount),
      userId,
      tier,
      turnId,
    );
  } finally {
    await settleTurn(terminal, { conversationId, turnId });
  }
}
