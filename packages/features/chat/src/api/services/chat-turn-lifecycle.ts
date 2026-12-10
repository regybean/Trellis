import type {
  EntitlementsProvider,
  SubscriptionTier,
} from '@acme/entitlements';
import { logger } from '@acme/logger';
import { redis } from '@acme/redis';

import type { RecordedSources } from '../schemas/message-source-schema';
import { env } from '../../env';
import {
  chatAbortKey,
  chatInflightKey,
  chatRefundedKey,
  chatStreamKey,
} from '../chat-keys';
import { createConversation, persistUserMessage } from './chat-memory';
import { enqueueGenerationTurn } from './chat-queue';

export type TurnTerminalKind = 'done' | 'cancelled' | 'error';

export interface TurnRef {
  conversationId: string;
  turnId: string;
}

// See ../../../docs/adr/0006-credits-metered-in-the-turn-control-plane.md
export interface BeginTurnInput extends TurnRef {
  userId: string;
  tier: SubscriptionTier;
  query: string;
  dataSources: RecordedSources;
  conversationExists: boolean;
  consume: () => Promise<void>;
}

async function acquireInflightLock({ conversationId, turnId }: TurnRef) {
  const acquired = await redis.set(chatInflightKey(conversationId), turnId, {
    NX: true,
    EX: env.INFLIGHT_LOCK_TTL,
  });
  return acquired !== null;
}

async function releaseInflightLock({ conversationId, turnId }: TurnRef) {
  return redis.compareAndDelete(chatInflightKey(conversationId), turnId);
}

async function discardStaleStream(conversationId: string) {
  await redis.del(chatStreamKey(conversationId));
}

export async function readInflightTurn(conversationId: string) {
  return redis.get(chatInflightKey(conversationId));
}

export async function isTurnAborted({ conversationId, turnId }: TurnRef) {
  return (await redis.get(chatAbortKey(conversationId))) === turnId;
}

export async function refundTurnCredits(
  refund: EntitlementsProvider['refund'],
  userId: string,
  tier: SubscriptionTier,
  turnId: string,
) {
  const acquired = await redis.set(chatRefundedKey(turnId), '1', { NX: true });
  if (acquired === null) return false;
  await refund(userId, tier, env.CREDITS_PER_TURN);
  return true;
}

export async function beginTurn(input: BeginTurnInput) {
  const { conversationId, turnId, userId, tier, query, dataSources } = input;
  const ref: TurnRef = { conversationId, turnId };

  const acquired = await acquireInflightLock(ref);
  if (!acquired) return { status: 'alreadyInflight' as const };

  try {
    await discardStaleStream(conversationId);
    if (!input.conversationExists) {
      await createConversation(conversationId, userId);
    }
    await persistUserMessage(conversationId, userId, query);
    await input.consume();
    await enqueueGenerationTurn({
      conversationId,
      turnId,
      userId,
      tier,
      query,
      dataSources,
    });
    return { status: 'accepted' as const };
  } catch (error) {
    await releaseInflightLock(ref);
    throw error;
  }
}

export async function settleTurn(kind: TurnTerminalKind, ref: TurnRef) {
  const { conversationId, turnId } = ref;
  logger.debug({ conversationId, turnId, kind }, 'chat: turn settled');
  await redis.expire(
    chatStreamKey(conversationId),
    env.STREAM_POST_TERMINAL_TTL,
  );
  await redis.del(chatAbortKey(conversationId));
  await releaseInflightLock(ref);
}

export async function abortTurn({ conversationId, turnId }: TurnRef) {
  await redis.set(chatAbortKey(conversationId), turnId, {
    EX: env.ABORT_SIGNAL_TTL,
  });
}

export async function reconcileTurn(
  refund: EntitlementsProvider['refund'],
  userId: string,
  tier: SubscriptionTier,
  ref: TurnRef,
) {
  const refunded = await refundTurnCredits(refund, userId, tier, ref.turnId);
  await redis.del(chatStreamKey(ref.conversationId));
  await redis.del(chatAbortKey(ref.conversationId));
  await releaseInflightLock(ref);
  return { refunded };
}
