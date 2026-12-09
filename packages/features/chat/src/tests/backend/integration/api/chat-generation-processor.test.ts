import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  EntitlementsProvider,
  SubscriptionTier,
} from '@acme/entitlements';
import type { Job } from '@acme/queue';
import { createMockEntitlements } from '@acme/entitlements/testing';
import { memory } from '@acme/rag';
import {
  createDataSource,
  deleteDataSource,
  listDataSources,
  renameDataSource,
} from '@acme/rag/server';
import { redis } from '@acme/redis';

import type { GenerationJob } from '../../../../api/services/chat-queue';
import {
  chatAbortKey,
  chatInflightKey,
  chatRefundedKey,
  chatStreamKey,
} from '../../../../api/chat-keys';
import { chatAgent } from '../../../../api/services/chat-agent';
import { createChatGenerationProcessor } from '../../../../api/services/chat-generation-processor';
import { chatStream, coalesce } from '../../../../api/services/chat-stream';
import { listConversationSources } from '../../../../api/services/message-sources';
import { env } from '../../../../env';
import { fakeAgentStream, throwingAgentStream } from '../../setup';
import {
  createTestChat,
  createTestSessionId,
  createTestUserId,
} from '../../utils/fixtures';

const { CREDITS_PER_TURN } = env;

interface RefundCall {
  userId: string;
  tier: SubscriptionTier;
  amount: number;
}

function makeRecordingProvider() {
  const refundCalls: RefundCall[] = [];
  const provider: EntitlementsProvider = {
    ...createMockEntitlements({
      tier: 'Basic',
      credits: { remaining: 100, limit: 100, resetAt: 0 },
    }),
    refund(userId, tier, amount) {
      refundCalls.push({ userId, tier, amount });
      return Promise.resolve();
    },
  };
  return { provider, refundCalls };
}

function makeJob(overrides: Partial<GenerationJob> = {}): Job<GenerationJob> {
  const sessionId = createTestSessionId();
  const userId = createTestUserId();
  return {
    data: {
      conversationId: sessionId,
      turnId: crypto.randomUUID(),
      userId,
      tier: 'Basic',
      query: 'Hello, world!',
      dataSources: [],
      ...overrides,
    },
  } as Job<GenerationJob>;
}

function streamField(fields: string[], name: string): string | undefined {
  const idx = fields.indexOf(name);
  if (idx === -1) return undefined;
  return fields.at(idx + 1);
}

async function settledMessageId(conversationId: string) {
  const entries = await redis.xRange(chatStreamKey(conversationId), '-', '+');
  return streamField(entries.at(-1)?.[1] ?? [], 'messageId');
}

const receipts = (conversationId: string, ownerId: string) =>
  listConversationSources({ conversationId, ownerId });

async function readStreamEvents(conversationId: string) {
  const entries = await chatStream(conversationId).read();
  return coalesce(entries).map((e) => e.event);
}

describe('chatGenerationProcessor', () => {
  let refundCalls: RefundCall[];
  let processor: ReturnType<typeof createChatGenerationProcessor>;

  beforeEach(() => {
    const recording = makeRecordingProvider();
    refundCalls = recording.refundCalls;
    processor = createChatGenerationProcessor(recording.provider);

    vi.spyOn(chatAgent, 'stream').mockResolvedValue(
      fakeAgentStream(['Test ', 'response ', 'from ', 'mocked ', 'LLM.']),
    );
  });

  describe('clean completion', () => {
    it('publishes delta entries and a done terminal to the Redis Stream', async () => {
      const job = makeJob();
      const { conversationId } = job.data;

      await createTestChat({
        sessionId: conversationId,
        userId: job.data.userId,
      });
      await processor(job);

      const entries = await redis.xRange(
        chatStreamKey(conversationId),
        '-',
        '+',
      );
      expect(entries.length).toBeGreaterThan(1);

      const lastFields = entries.at(-1)?.[1] ?? [];
      expect(streamField(lastFields, 'type')).toBe('done');
    });

    it('publishes the delta sequence the reader reassembles to the LLM output', async () => {
      const job = makeJob();
      const { conversationId } = job.data;

      await createTestChat({
        sessionId: conversationId,
        userId: job.data.userId,
      });
      await processor(job);

      const events = await readStreamEvents(conversationId);
      const text = events
        .filter((e) => e.type === 'delta')
        .map((e) => e.chunk)
        .join('');
      expect(text).toBe('Test response from mocked LLM.');
      expect(events.at(-1)?.type).toBe('done');
    });

    it('carries the persisted assistant Message id on done (no recall scan)', async () => {
      const job = makeJob();
      const { conversationId, userId } = job.data;

      await createTestChat({ sessionId: conversationId, userId });
      await processor(job);

      const events = await readStreamEvents(conversationId);
      const terminal = events.at(-1);
      if (terminal?.type !== 'done') {
        throw new Error(`expected a done terminal, got ${terminal?.type}`);
      }

      const { messages } = await memory.recall({
        threadId: conversationId,
        resourceId: userId,
        perPage: false,
      });
      const assistant = messages.filter((m) => m.role === 'assistant');
      expect(assistant).toHaveLength(1);
      expect(assistant[0]?.id).toBe(terminal.messageId);
    });

    it('persists the assistant Message so chat.get returns it', async () => {
      const job = makeJob();
      const { conversationId, userId } = job.data;

      await createTestChat({ sessionId: conversationId, userId });
      await processor(job);

      const { messages } = await memory.recall({
        threadId: conversationId,
        resourceId: userId,
        perPage: false,
      });
      const assistantMessages = messages.filter((m) => m.role === 'assistant');
      expect(assistantMessages).toHaveLength(1);
      expect(assistantMessages[0]?.content).toBeDefined();
    });

    it('includes the persisted messageId in the done terminal', async () => {
      const job = makeJob();
      const { conversationId, userId } = job.data;

      await createTestChat({ sessionId: conversationId, userId });
      await processor(job);

      const entries = await redis.xRange(
        chatStreamKey(conversationId),
        '-',
        '+',
      );
      const lastFields = entries.at(-1)?.[1] ?? [];
      expect(streamField(lastFields, 'type')).toBe('done');
      expect(streamField(lastFields, 'messageId')).toBeTruthy();
    });

    it('releases the in-flight lock after completion', async () => {
      const job = makeJob();
      const { conversationId, turnId } = job.data;

      await createTestChat({
        sessionId: conversationId,
        userId: job.data.userId,
      });

      await redis.set(chatInflightKey(conversationId), turnId, {
        EX: 3600,
        NX: true,
      });

      await processor(job);

      const lock = await redis.get(chatInflightKey(conversationId));
      expect(lock).toBeNull();
    });

    it('sets the thread title on the first Turn', async () => {
      const job = makeJob({ query: 'What is the capital of France?' });
      const { conversationId, userId } = job.data;

      await createTestChat({ sessionId: conversationId, userId });
      await processor(job);

      const thread = await memory.getThreadById({ threadId: conversationId });
      expect(thread?.title).not.toBe('New conversation');
      expect(thread?.title).toBeTruthy();
    });
  });

  describe('abort path', () => {
    it('emits cancelled terminal and persists non-empty partial', async () => {
      const job = makeJob();
      const { conversationId, turnId, userId } = job.data;

      await createTestChat({ sessionId: conversationId, userId });

      vi.spyOn(chatAgent, 'stream').mockResolvedValue(
        fakeAgentStream(['partial response', ' more text']),
      );

      await redis.set(chatAbortKey(conversationId), turnId, { EX: 300 });

      await processor(job);

      const entries = await redis.xRange(
        chatStreamKey(conversationId),
        '-',
        '+',
      );
      const lastFields = entries.at(-1)?.[1] ?? [];
      expect(streamField(lastFields, 'type')).toBe('cancelled');

      expect(streamField(lastFields, 'messageId')).toBeTruthy();
    });

    it('emits cancelled terminal without messageId when partial is empty', async () => {
      const job = makeJob();
      const { conversationId, turnId, userId } = job.data;

      await createTestChat({ sessionId: conversationId, userId });

      vi.spyOn(chatAgent, 'stream').mockResolvedValue(fakeAgentStream([]));
      await redis.set(chatAbortKey(conversationId), turnId, { EX: 300 });

      await processor(job);

      const entries = await redis.xRange(
        chatStreamKey(conversationId),
        '-',
        '+',
      );
      const lastFields = entries.at(-1)?.[1] ?? [];
      expect(streamField(lastFields, 'type')).toBe('cancelled');
      expect(streamField(lastFields, 'messageId')).toBeUndefined();
    });
  });

  describe('error path', () => {
    it('emits error terminal and no assistant message is persisted', async () => {
      const job = makeJob();
      const { conversationId, userId } = job.data;

      await createTestChat({ sessionId: conversationId, userId });
      vi.spyOn(chatAgent, 'stream').mockResolvedValue(
        throwingAgentStream(['partial'], new Error('LLM exploded')),
      );

      await processor(job);

      const entries = await redis.xRange(
        chatStreamKey(conversationId),
        '-',
        '+',
      );
      const lastFields = entries.at(-1)?.[1] ?? [];
      expect(streamField(lastFields, 'type')).toBe('error');

      const { messages } = await memory.recall({
        threadId: conversationId,
        resourceId: userId,
        perPage: false,
      });
      expect(messages.filter((m) => m.role === 'assistant')).toHaveLength(0);
    });

    it('sets the refund guard key on error', async () => {
      const job = makeJob();
      const { conversationId, turnId, userId } = job.data;

      await createTestChat({ sessionId: conversationId, userId });
      vi.spyOn(chatAgent, 'stream').mockResolvedValue(
        throwingAgentStream([], new Error('LLM failed')),
      );

      await processor(job);

      const guardValue = await redis.get(chatRefundedKey(turnId));
      expect(guardValue).toBe('1');
    });

    it('refunds the Turn credit through the injected provider on error', async () => {
      const job = makeJob({ tier: 'Standard' });
      const { conversationId, userId, tier } = job.data;

      await createTestChat({ sessionId: conversationId, userId });
      vi.spyOn(chatAgent, 'stream').mockResolvedValue(
        throwingAgentStream([], new Error('LLM failed')),
      );

      await processor(job);

      expect(refundCalls).toEqual([{ userId, tier, amount: CREDITS_PER_TURN }]);
    });

    it('does not double-refund when refund guard is already set', async () => {
      const job = makeJob();
      const { conversationId, turnId, userId } = job.data;

      await createTestChat({ sessionId: conversationId, userId });

      await redis.set(chatRefundedKey(turnId), '1', { NX: true });

      vi.spyOn(chatAgent, 'stream').mockResolvedValue(
        throwingAgentStream([], new Error('LLM failed')),
      );

      await expect(processor(job)).resolves.not.toThrow();
      expect(refundCalls).toEqual([]);
    });
  });

  describe('per-Message Source receipt', () => {
    const sourceOwners: string[] = [];

    afterEach(async () => {
      for (const ownerId of sourceOwners.splice(0)) {
        for (const source of await listDataSources({ ownerId })) {
          await deleteDataSource({ ownerId, id: source.id });
        }
      }
    });

    async function seedSource(ownerId: string, name: string) {
      sourceOwners.push(ownerId);
      const { id } = await createDataSource({
        ownerId,
        id: crypto.randomUUID(),
        name,
      });
      return { id, name };
    }

    it('records the selected Sources by id and name against the assistant Message', async () => {
      const userId = createTestUserId();
      const work = await seedSource(userId, 'Work notes');
      const personal = await seedSource(userId, 'Personal');
      const job = makeJob({ userId, dataSources: [work, personal] });
      const { conversationId } = job.data;

      await createTestChat({ sessionId: conversationId, userId });
      await processor(job);

      expect(await receipts(conversationId, userId)).toEqual([
        {
          messageId: await settledMessageId(conversationId),
          sources: [work, personal],
        },
      ]);
    });

    it('writes an empty collection, distinguishable from no record at all', async () => {
      const userId = createTestUserId();
      const job = makeJob({ userId, dataSources: [] });
      const { conversationId } = job.data;

      await createTestChat({ sessionId: conversationId, userId });
      await processor(job);

      const recorded = await receipts(conversationId, userId);
      expect(recorded).toHaveLength(1);
      expect(recorded[0]?.sources).toEqual([]);
    });

    it('writes no row for a Turn that fails, so the sticky set reads through', async () => {
      const userId = createTestUserId();
      const work = await seedSource(userId, 'Work notes');
      const conversationId = createTestSessionId();

      await createTestChat({ sessionId: conversationId, userId });

      await processor(makeJob({ userId, conversationId, dataSources: [work] }));

      vi.spyOn(chatAgent, 'stream').mockResolvedValue(
        throwingAgentStream([], new Error('LLM failed')),
      );
      await processor(makeJob({ userId, conversationId, dataSources: [] }));

      const recorded = await receipts(conversationId, userId);
      expect(recorded).toHaveLength(1);
      expect(recorded.at(-1)?.sources).toEqual([work]);
    });

    it('keeps the name a Source had when the Turn settled, after a rename', async () => {
      const userId = createTestUserId();
      const source = await seedSource(userId, 'Work notes');
      const job = makeJob({ userId, dataSources: [source] });
      const { conversationId } = job.data;

      await createTestChat({ sessionId: conversationId, userId });
      await processor(job);

      await renameDataSource({
        ownerId: userId,
        id: source.id,
        name: 'Renamed after the fact',
      });

      const [recorded] = await receipts(conversationId, userId);
      expect(recorded?.sources).toEqual([
        { id: source.id, name: 'Work notes' },
      ]);
    });
  });
});
