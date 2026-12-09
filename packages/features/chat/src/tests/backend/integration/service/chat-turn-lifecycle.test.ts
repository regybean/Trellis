import { describe, expect, it } from 'vitest';

import type {
  EntitlementsProvider,
  SubscriptionTier,
} from '@acme/entitlements';
import { redis } from '@acme/redis';

import type { TurnTerminalKind } from '../../../../api/services/chat-turn-lifecycle';
import {
  chatAbortKey,
  chatInflightKey,
  chatRefundedKey,
  chatStreamKey,
} from '../../../../api/chat-keys';
import {
  abortTurn,
  beginTurn,
  isTurnAborted,
  readInflightTurn,
  reconcileTurn,
  refundTurnCredits,
  settleTurn,
} from '../../../../api/services/chat-turn-lifecycle';
import { env } from '../../../../env';
import {
  createTestChat,
  createTestSessionId,
  createTestUserId,
} from '../../utils/fixtures';

const { CREDITS_PER_TURN, STREAM_POST_TERMINAL_TTL } = env;

interface RefundCall {
  userId: string;
  tier: SubscriptionTier;
  amount: number;
}

function makeRecordingRefund() {
  const calls: RefundCall[] = [];
  const refund: EntitlementsProvider['refund'] = (userId, tier, amount) => {
    calls.push({ userId, tier, amount });
    return Promise.resolve();
  };
  return { refund, calls };
}

async function seedConversation() {
  const userId = createTestUserId();
  const conversationId = createTestSessionId();
  await createTestChat({ userId, sessionId: conversationId });
  return { userId, conversationId, turnId: crypto.randomUUID() };
}

function beginInput(
  seed: Awaited<ReturnType<typeof seedConversation>>,
  consume: () => Promise<void>,
) {
  return {
    conversationId: seed.conversationId,
    turnId: seed.turnId,
    userId: seed.userId,
    tier: 'Basic' as SubscriptionTier,
    query: 'Hello there',
    dataSources: [],
    conversationExists: true,
    consume,
  };
}

const noopConsume = () => Promise.resolve();

describe('beginTurn', () => {
  it('acquires the In-flight lock valued by turnId', async () => {
    const seed = await seedConversation();
    expect(await readInflightTurn(seed.conversationId)).toBeNull();

    const result = await beginTurn(beginInput(seed, noopConsume));

    expect(result).toEqual({ status: 'accepted' });
    expect(await readInflightTurn(seed.conversationId)).toBe(seed.turnId);
  });

  it('reports alreadyInflight and leaves the live Turn holding the lock', async () => {
    const seed = await seedConversation();
    const liveTurnId = crypto.randomUUID();
    await redis.set(chatInflightKey(seed.conversationId), liveTurnId, {
      NX: true,
    });

    const result = await beginTurn(beginInput(seed, noopConsume));

    expect(result).toEqual({ status: 'alreadyInflight' });
    expect(await readInflightTurn(seed.conversationId)).toBe(liveTurnId);
  });

  it('unwinds the lock when a begin step fails, and rethrows', async () => {
    const seed = await seedConversation();
    const failure = new Error('credits exhausted');

    await expect(
      beginTurn(beginInput(seed, () => Promise.reject(failure))),
    ).rejects.toThrow(failure);

    expect(await readInflightTurn(seed.conversationId)).toBeNull();
  });

  it('does not unwind a lock a newer Turn acquired while this one was failing', async () => {
    const seed = await seedConversation();
    const nextTurnId = crypto.randomUUID();

    await expect(
      beginTurn(
        beginInput(seed, async () => {
          await redis.del(chatInflightKey(seed.conversationId));
          await redis.set(chatInflightKey(seed.conversationId), nextTurnId, {
            NX: true,
          });
          throw new Error('credits exhausted');
        }),
      ),
    ).rejects.toThrow('credits exhausted');

    expect(await readInflightTurn(seed.conversationId)).toBe(nextTurnId);
  });
});

describe('settleTurn', () => {
  const kinds: TurnTerminalKind[] = ['done', 'cancelled', 'error'];

  it.each(kinds)(
    'shortens the Stream, drops the abort signal and releases the lock on %s',
    async (kind) => {
      const { conversationId, turnId } = await seedConversation();
      const streamKey = chatStreamKey(conversationId);
      await redis.xAdd(streamKey, '*', { chunk: 'token' });
      await redis.set(chatInflightKey(conversationId), turnId, { NX: true });
      await abortTurn({ conversationId, turnId });

      await settleTurn(kind, { conversationId, turnId });

      expect(await redis.xLen(streamKey)).toBe(1);
      const ttl = await redis.ttl(streamKey);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(STREAM_POST_TERMINAL_TTL);

      expect(await redis.get(chatAbortKey(conversationId))).toBeNull();
      expect(await readInflightTurn(conversationId)).toBeNull();
    },
  );

  it('leaves a lock already re-acquired by a newer Turn held', async () => {
    const { conversationId, turnId } = await seedConversation();
    const nextTurnId = crypto.randomUUID();
    await redis.set(chatInflightKey(conversationId), nextTurnId, { NX: true });

    await settleTurn('done', { conversationId, turnId });

    expect(await readInflightTurn(conversationId)).toBe(nextTurnId);
  });
});

describe('reconcileTurn', () => {
  it('refunds, hard-deletes the Stream, drops the abort signal and releases the lock', async () => {
    const { userId, conversationId, turnId } = await seedConversation();
    const streamKey = chatStreamKey(conversationId);
    await redis.xAdd(streamKey, '*', { chunk: 'orphaned partial' });
    await redis.set(chatInflightKey(conversationId), turnId, { NX: true });
    await abortTurn({ conversationId, turnId });
    const { refund, calls } = makeRecordingRefund();

    const result = await reconcileTurn(refund, userId, 'Basic', {
      conversationId,
      turnId,
    });

    expect(result).toEqual({ refunded: true });
    expect(calls).toEqual([
      { userId, tier: 'Basic', amount: CREDITS_PER_TURN },
    ]);
    expect(await redis.exists(streamKey)).toBe(0);
    expect(await redis.get(chatAbortKey(conversationId))).toBeNull();
    expect(await readInflightTurn(conversationId)).toBeNull();
  });

  it('is idempotent — a second reconcile refunds nothing', async () => {
    const { userId, conversationId, turnId } = await seedConversation();
    const { refund, calls } = makeRecordingRefund();
    const ref = { conversationId, turnId };

    expect(await reconcileTurn(refund, userId, 'Basic', ref)).toEqual({
      refunded: true,
    });
    expect(await reconcileTurn(refund, userId, 'Basic', ref)).toEqual({
      refunded: false,
    });

    expect(calls).toHaveLength(1);
    expect(await redis.get(chatRefundedKey(turnId))).toBe('1');
  });

  it('admits exactly one refund when the worker error path and reconcile race', async () => {
    const { userId, conversationId, turnId } = await seedConversation();
    const { refund, calls } = makeRecordingRefund();

    const results = await Promise.all([
      refundTurnCredits(refund, userId, 'Basic', turnId),
      reconcileTurn(refund, userId, 'Basic', { conversationId, turnId }).then(
        (r) => r.refunded,
      ),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
    expect(calls).toHaveLength(1);
  });
});

describe('abortTurn / isTurnAborted', () => {
  it('reports aborted only for the Turn the stop named', async () => {
    const { conversationId, turnId } = await seedConversation();
    expect(await isTurnAborted({ conversationId, turnId })).toBe(false);

    await abortTurn({ conversationId, turnId });

    expect(await isTurnAborted({ conversationId, turnId })).toBe(true);
    expect(
      await isTurnAborted({ conversationId, turnId: crypto.randomUUID() }),
    ).toBe(false);
  });
});
