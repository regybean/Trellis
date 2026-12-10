import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { memory } from '@acme/rag';
import {
  createDataSource,
  deleteDataSource,
  listDataSources,
  uploadDoc,
} from '@acme/rag/server';
import { redis } from '@acme/redis';

import type { TestContextOptions } from '../../utils/test-context';
import {
  chatAbortKey,
  chatInflightKey,
  chatRefundedKey,
  chatStreamKey,
} from '../../../../api/chat-keys';
import { appRouter } from '../../../../api/root';
import {
  _generationQueue,
  generationJobId,
} from '../../../../api/services/chat-queue';
import { drainChatStream } from '../../utils/drain-chat-stream';
import {
  createTestChat,
  createTestChatWithMessages,
  createTestSessionId,
  createTestUserId,
} from '../../utils/fixtures';
import { cleanupTestData, createTestContext } from '../../utils/test-context';

function createCaller(opts: TestContextOptions) {
  const ctx = createTestContext(opts);
  return appRouter.createCaller(ctx);
}

function findBySession<T extends { sessionId: string }>(
  items: T[],
  sessionId: string,
) {
  return items.find((c) => c.sessionId === sessionId);
}

const baseCredits = {
  remaining: 100,
  limit: 100,
  resetAt: Date.now() + 86_400_000,
};

async function jobPayload(conversationId: string, turnId: string) {
  const job = await _generationQueue.getJob(
    generationJobId(conversationId, turnId),
  );
  return job?.data;
}

const sourceOwners: string[] = [];

async function seedSource(ownerId: string, name: string) {
  sourceOwners.push(ownerId);
  const { id } = await createDataSource({
    ownerId,
    id: crypto.randomUUID(),
    name,
  });
  return { id, name };
}

async function seedDocument(
  ownerId: string,
  dataSourceId: string,
  fileName: string,
) {
  const file = new File([`Content of ${fileName} worth chunking.`], fileName, {
    type: 'text/plain',
  });
  await uploadDoc(file, { ownerId, dataSourceId });
}

const byDataSourceId = <T extends { dataSourceId: string }>(rows: T[]) =>
  rows.toSorted((a, b) => a.dataSourceId.localeCompare(b.dataSourceId));

async function sweepSeededSources() {
  for (const ownerId of sourceOwners.splice(0)) {
    for (const source of await listDataSources({ ownerId })) {
      await deleteDataSource({ ownerId, id: source.id });
    }
  }
}

describe('chatRouter', () => {
  beforeEach(async () => {
    await cleanupTestData();
  });

  afterEach(sweepSeededSources);

  describe('middleware (tested once)', () => {
    describe('adminProcedure authorization', () => {
      it('rejects non-admin users', async () => {
        const caller = createCaller({
          userId: createTestUserId(),
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        await expect(
          caller.chat.adminGet({ sessionId: createTestSessionId() }),
        ).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
      });

      it('allows admin users', async () => {
        const ownerUserId = createTestUserId('owner');
        const adminUserId = createTestUserId('admin');
        const chat = await createTestChat({ userId: ownerUserId });

        const caller = createCaller({
          userId: adminUserId,
          role: 'admin',
          tier: 'Basic',
          credits: baseCredits,
        });

        const result = await caller.chat.adminGet({
          sessionId: chat.sessionId,
        });

        expect(result).toMatchObject({
          sessionId: chat.sessionId,
          userId: ownerUserId,
        });
      });
    });

    describe('conversation ownership', () => {
      it('rejects reading a conversation owned by another user (existing builder)', async () => {
        const ownerUserId = createTestUserId('owner');
        const otherUserId = createTestUserId('other');
        const { chat } = await createTestChatWithMessages({
          userId: ownerUserId,
        });

        const caller = createCaller({
          userId: otherUserId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        await expect(
          caller.chat.get({ sessionId: chat.sessionId }),
        ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      });

      it('rejects deleting a conversation owned by another user, leaving it intact', async () => {
        const ownerUserId = createTestUserId('owner');
        const otherUserId = createTestUserId('other');
        const chat = await createTestChat({ userId: ownerUserId });

        const caller = createCaller({
          userId: otherUserId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        await expect(
          caller.chat.delete({ sessionId: chat.sessionId }),
        ).rejects.toMatchObject({ code: 'FORBIDDEN' });

        const thread = await memory.getThreadById({ threadId: chat.sessionId });
        expect(thread).not.toBeNull();
      });

      it('rejects creating against a conversation owned by another user (owned builder)', async () => {
        const ownerUserId = createTestUserId('owner');
        const otherUserId = createTestUserId('other');
        const chat = await createTestChat({ userId: ownerUserId });

        const caller = createCaller({
          userId: otherUserId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        await expect(
          caller.chat.create({ sessionId: chat.sessionId }),
        ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      });

      it('returns empty history when reading a not-yet-created conversation', async () => {
        const caller = createCaller({
          userId: createTestUserId(),
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        await expect(
          caller.chat.get({ sessionId: createTestSessionId() }),
        ).resolves.toEqual([]);
      });

      it('returns NOT_FOUND when deleting an absent conversation', async () => {
        const caller = createCaller({
          userId: createTestUserId(),
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        await expect(
          caller.chat.delete({ sessionId: createTestSessionId() }),
        ).rejects.toMatchObject({ code: 'NOT_FOUND' });
      });

      it('rejects reading a conversation owned by another user (byId builder)', async () => {
        const ownerUserId = createTestUserId('owner');
        const otherUserId = createTestUserId('other');
        const chat = await createTestChat({ userId: ownerUserId });

        const caller = createCaller({
          userId: otherUserId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        await expect(
          caller.chat.stream({ conversationId: chat.sessionId }),
        ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      });
    });
  });

  describe('create', () => {
    it('creates a new chat session', async () => {
      const userId = createTestUserId();
      const sessionId = createTestSessionId();
      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: baseCredits,
      });

      const result = await caller.chat.create({ sessionId });

      expect(result).toMatchObject({ sessionId, userId });

      const thread = await memory.getThreadById({ threadId: sessionId });
      expect(thread).not.toBeNull();
      expect(thread?.resourceId).toBe(userId);
    });

    it('returns existing chat if sessionId already exists (idempotent)', async () => {
      const userId = createTestUserId();
      const existingChat = await createTestChat({ userId });
      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: baseCredits,
      });

      const result = await caller.chat.create({
        sessionId: existingChat.sessionId,
      });

      expect(result).toMatchObject({
        sessionId: existingChat.sessionId,
        userId,
      });
    });
  });

  describe('get', () => {
    describe('data retrieval', () => {
      it('returns empty array for chat with no messages (zero)', async () => {
        const userId = createTestUserId();
        const chat = await createTestChat({ userId });

        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        const result = await caller.chat.get({ sessionId: chat.sessionId });

        expect(result).toEqual([]);
      });

      it('returns single message (one)', async () => {
        const userId = createTestUserId();
        const { chat } = await createTestChatWithMessages({
          userId,
          messageCount: 1,
        });

        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        const result = await caller.chat.get({ sessionId: chat.sessionId });

        expect(result).toHaveLength(1);
      });

      it('returns all messages in order (many)', async () => {
        const userId = createTestUserId();
        const { chat } = await createTestChatWithMessages({
          userId,
          messageCount: 10,
        });

        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        const result = await caller.chat.get({ sessionId: chat.sessionId });

        expect(result).toHaveLength(10);
        expect(result[0]).toMatchObject({ role: 'user' });
        expect(result[1]).toMatchObject({ role: 'assistant' });
      });
    });
  });

  describe('delete', () => {
    describe('deletion behavior', () => {
      it('deletes chat and returns deleted record', async () => {
        const userId = createTestUserId();
        const chat = await createTestChat({ userId });

        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        const result = await caller.chat.delete({ sessionId: chat.sessionId });

        expect(result).toMatchObject({ sessionId: chat.sessionId, userId });

        const thread = await memory.getThreadById({ threadId: chat.sessionId });
        expect(thread).toBeNull();
      });
    });
  });

  describe('list', () => {
    it('returns empty array for a user with no conversations (zero)', async () => {
      const userId = createTestUserId();
      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: baseCredits,
      });

      const result = await caller.chat.list();

      expect(result).toEqual([]);
    });

    it("returns only the caller's own conversations (many)", async () => {
      const userId = createTestUserId();
      const otherUserId = createTestUserId('other');

      const chat1 = await createTestChat({ userId });
      const chat2 = await createTestChat({ userId });
      await createTestChat({ userId: otherUserId });

      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: baseCredits,
      });

      const result = await caller.chat.list();

      expect(result).toHaveLength(2);
      const sessionIds = result.map((c) => c.sessionId);
      expect(sessionIds).toContain(chat1.sessionId);
      expect(sessionIds).toContain(chat2.sessionId);
    });
  });

  describe('setFolder', () => {
    it('assigns a conversation to an owned folder', async () => {
      const userId = createTestUserId();
      const chat = await createTestChat({ userId });
      const folderId = createTestSessionId();
      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: baseCredits,
      });

      await caller.chat.folders.create({ id: folderId, name: 'My Folder' });
      const result = await caller.chat.setFolder({
        sessionId: chat.sessionId,
        folderId,
      });

      expect(result).toEqual({ sessionId: chat.sessionId, folderId });

      const listed = await caller.chat.list();
      const conv = listed.find((c) => c.sessionId === chat.sessionId);
      expect(conv?.folderId).toBe(folderId);
    });

    it('clears a folder assignment with folderId: null', async () => {
      const userId = createTestUserId();
      const chat = await createTestChat({ userId });
      const folderId = createTestSessionId();
      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: baseCredits,
      });

      await caller.chat.folders.create({ id: folderId, name: 'My Folder' });
      await caller.chat.setFolder({ sessionId: chat.sessionId, folderId });

      const result = await caller.chat.setFolder({
        sessionId: chat.sessionId,
        folderId: null,
      });

      expect(result).toEqual({ sessionId: chat.sessionId, folderId: null });

      const listed = await caller.chat.list();
      const conv = listed.find((c) => c.sessionId === chat.sessionId);
      expect(conv?.folderId).toBeNull();
    });

    it('rejects a folder owned by another user', async () => {
      const userId = createTestUserId();
      const otherUserId = createTestUserId('other');
      const chat = await createTestChat({ userId });
      const folderId = createTestSessionId();

      const otherCaller = createCaller({
        userId: otherUserId,
        role: 'user',
        tier: 'Basic',
        credits: baseCredits,
      });
      await otherCaller.chat.folders.create({ id: folderId, name: 'Theirs' });

      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: baseCredits,
      });
      await expect(
        caller.chat.setFolder({ sessionId: chat.sessionId, folderId }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    });
  });

  describe('folders', () => {
    describe('list', () => {
      it('returns empty array when user has no folders (zero)', async () => {
        const userId = createTestUserId();
        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        expect(await caller.chat.folders.list()).toEqual([]);
      });

      it("returns only the caller's own folders (one)", async () => {
        const userId = createTestUserId();
        const otherUserId = createTestUserId('other');
        const folderId = createTestSessionId();
        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });
        const otherCaller = createCaller({
          userId: otherUserId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        await caller.chat.folders.create({ id: folderId, name: 'Mine' });
        await otherCaller.chat.folders.create({
          id: createTestSessionId(),
          name: 'Theirs',
        });

        const result = await caller.chat.folders.list();

        expect(result).toHaveLength(1);
        expect(result[0]?.id).toBe(folderId);
        expect(result[0]?.name).toBe('Mine');
      });
    });

    describe('delete', () => {
      it('removes the folder and returns its id', async () => {
        const userId = createTestUserId();
        const folderId = createTestSessionId();
        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        await caller.chat.folders.create({ id: folderId, name: 'To Delete' });
        const result = await caller.chat.folders.delete({ id: folderId });

        expect(result).toEqual({ id: folderId });
        expect(await caller.chat.folders.list()).toEqual([]);
      });

      it('does not remove conversations assigned to the deleted folder (lazy delete)', async () => {
        const userId = createTestUserId();
        const folderId = createTestSessionId();
        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        const chat = await createTestChat({ userId });
        await caller.chat.folders.create({ id: folderId, name: 'Folder' });
        await caller.chat.setFolder({ sessionId: chat.sessionId, folderId });

        await caller.chat.folders.delete({ id: folderId });

        const listed = await caller.chat.list();
        const conv = findBySession(listed, chat.sessionId);
        expect(conv).toBeDefined();
        expect(conv?.folderId).toBe(folderId);
      });
    });
  });

  describe('adminList', () => {
    it('returns empty array when user has no chats (zero)', async () => {
      const targetUserId = createTestUserId('target');
      const adminUserId = createTestUserId('admin');

      const caller = createCaller({
        userId: adminUserId,
        role: 'admin',
        tier: 'Basic',
        credits: baseCredits,
      });

      const result = await caller.chat.adminList({ userId: targetUserId });

      expect(result).toEqual([]);
    });

    it('returns single chat (one)', async () => {
      const targetUserId = createTestUserId('target');
      const adminUserId = createTestUserId('admin');

      await createTestChat({ userId: targetUserId });

      const caller = createCaller({
        userId: adminUserId,
        role: 'admin',
        tier: 'Basic',
        credits: baseCredits,
      });

      const result = await caller.chat.adminList({ userId: targetUserId });

      expect(result).toHaveLength(1);
      expect(result[0]?.userId).toBe(targetUserId);
    });

    it('returns all chats for specified user only (many)', async () => {
      const targetUserId = createTestUserId('target');
      const otherUserId = createTestUserId('other');
      const adminUserId = createTestUserId('admin');

      await createTestChat({ userId: targetUserId });
      await createTestChat({ userId: targetUserId });
      await createTestChat({ userId: targetUserId });
      await createTestChat({ userId: otherUserId });

      const caller = createCaller({
        userId: adminUserId,
        role: 'admin',
        tier: 'Basic',
        credits: baseCredits,
      });

      const result = await caller.chat.adminList({ userId: targetUserId });

      expect(result).toHaveLength(3);
      for (const chat of result) {
        expect(chat.userId).toBe(targetUserId);
      }
    });
  });

  describe('stream (reader)', () => {
    it('coalesces consecutive deltas drained in one batch, then closes on the done terminal', async () => {
      const conversationId = createTestSessionId();
      const streamKey = chatStreamKey(conversationId);
      await redis.xAdd(streamKey, '*', { chunk: 'Hello' });
      await redis.xAdd(streamKey, '*', { chunk: ' world' });
      await redis.xAdd(streamKey, '*', { type: 'done', messageId: 'msg-1' });
      await redis.xAdd(streamKey, '*', { chunk: ' orphaned' });

      const entries = await drainChatStream(conversationId);

      expect(entries.map((e) => e.event)).toEqual([
        { type: 'delta', chunk: 'Hello world' },
        { type: 'done', messageId: 'msg-1' },
      ]);
    });

    it('resumes strictly after lastEventId (no duplicates, no gaps)', async () => {
      const conversationId = createTestSessionId();
      const streamKey = chatStreamKey(conversationId);
      await redis.xAdd(streamKey, '*', { chunk: 'a' });
      await redis.xAdd(streamKey, '*', { chunk: 'b' });

      const first = await drainChatStream(conversationId);
      expect(first.map((e) => e.event)).toEqual([
        { type: 'delta', chunk: 'ab' },
      ]);
      const lastSeenId = first.at(-1)?.id;
      expect(lastSeenId).toBeDefined();

      await redis.xAdd(streamKey, '*', { chunk: 'c' });
      await redis.xAdd(streamKey, '*', { type: 'done', messageId: 'm' });

      const resumed = await drainChatStream(conversationId, lastSeenId);
      expect(resumed.map((e) => e.event)).toEqual([
        { type: 'delta', chunk: 'c' },
        { type: 'done', messageId: 'm' },
      ]);
    });

    it('carries messageId on a cancelled terminal with a persisted partial', async () => {
      const conversationId = createTestSessionId();
      const streamKey = chatStreamKey(conversationId);
      await redis.xAdd(streamKey, '*', { chunk: 'partial' });
      await redis.xAdd(streamKey, '*', {
        type: 'cancelled',
        messageId: 'msg-partial',
      });

      const entries = await drainChatStream(conversationId);

      expect(entries.map((e) => e.event)).toEqual([
        { type: 'delta', chunk: 'partial' },
        { type: 'cancelled', messageId: 'msg-partial' },
      ]);
    });

    it('emits a cancelled terminal with null messageId when nothing was persisted', async () => {
      const conversationId = createTestSessionId();
      await redis.xAdd(chatStreamKey(conversationId), '*', {
        type: 'cancelled',
      });

      const entries = await drainChatStream(conversationId);

      expect(entries.map((e) => e.event)).toEqual([
        { type: 'cancelled', messageId: null },
      ]);
    });

    it('emits an error terminal carrying no messageId', async () => {
      const conversationId = createTestSessionId();
      await redis.xAdd(chatStreamKey(conversationId), '*', { type: 'error' });

      const entries = await drainChatStream(conversationId);

      expect(entries.map((e) => e.event)).toEqual([{ type: 'error' }]);
    });

    it('rejects a malformed terminal rather than misclassifying it as a delta', async () => {
      const conversationId = createTestSessionId();
      await redis.xAdd(chatStreamKey(conversationId), '*', { type: 'don' });

      await expect(drainChatStream(conversationId)).rejects.toThrow();
    });

    it('closes with an empty stream when no Turn is in-flight and no Stream exists', async () => {
      const conversationId = createTestSessionId();

      const entries = await drainChatStream(conversationId);

      expect(entries).toEqual([]);
    });
  });

  describe('send', () => {
    it('acquires the lock, persists the user Message, enqueues a job, returns accepted', async () => {
      const userId = createTestUserId();
      const conversationId = createTestSessionId();
      const turnId = crypto.randomUUID();
      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: baseCredits,
      });

      const result = await caller.chat.send({
        query: 'Hello there',
        conversationId,
        turnId,
      });

      expect(result).toEqual({ status: 'accepted', turnId });

      expect(await redis.get(chatInflightKey(conversationId))).toBe(turnId);

      const messages = await caller.chat.get({ sessionId: conversationId });
      const userMessages = messages.filter((m) => m.role === 'user');
      expect(userMessages).toHaveLength(1);
      expect(userMessages[0]?.text).toBe('Hello there');

      const job = await _generationQueue.getJob(
        generationJobId(conversationId, turnId),
      );
      expect(job?.data).toMatchObject({ conversationId, turnId, userId });
    });

    it('discards a prior Turn residual Stream so the next reader never replays it', async () => {
      const userId = createTestUserId();
      const conversationId = createTestSessionId();
      const streamKey = chatStreamKey(conversationId);
      await redis.xAdd(streamKey, '*', { chunk: 'previous answer' });
      await redis.xAdd(streamKey, '*', { type: 'done', messageId: 'msg-prev' });

      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: baseCredits,
      });

      await caller.chat.send({
        query: 'second question',
        conversationId,
        turnId: crypto.randomUUID(),
      });

      expect(await redis.xRange(streamKey, '-', '+')).toHaveLength(0);
    });

    it('does not discard a live Stream when it returns alreadyInflight', async () => {
      const userId = createTestUserId();
      const conversationId = createTestSessionId();
      await createTestChat({ userId, sessionId: conversationId });
      const streamKey = chatStreamKey(conversationId);

      await redis.set(chatInflightKey(conversationId), crypto.randomUUID());
      await redis.xAdd(streamKey, '*', { chunk: 'live token' });

      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: baseCredits,
      });

      const result = await caller.chat.send({
        query: 'racing send',
        conversationId,
        turnId: crypto.randomUUID(),
      });

      expect(result).toEqual({ status: 'alreadyInflight' });
      expect(await redis.xRange(streamKey, '-', '+')).toHaveLength(1);
    });

    it('returns alreadyInflight without duplicating work on a two-tab race', async () => {
      const userId = createTestUserId();
      const conversationId = createTestSessionId();
      await createTestChat({ userId, sessionId: conversationId });
      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: baseCredits,
      });

      const [a, b] = await Promise.all([
        caller.chat.send({
          query: 'first',
          conversationId,
          turnId: crypto.randomUUID(),
        }),
        caller.chat.send({
          query: 'second',
          conversationId,
          turnId: crypto.randomUUID(),
        }),
      ]);

      const statuses = [a.status, b.status];
      expect(statuses).toContain('accepted');
      expect(statuses).toContain('alreadyInflight');

      const messages = await caller.chat.get({ sessionId: conversationId });
      expect(messages.filter((m) => m.role === 'user')).toHaveLength(1);
    });

    it('rejects TOO_MANY_REQUESTS and releases the lock when credits are exhausted', async () => {
      const userId = createTestUserId();
      const conversationId = createTestSessionId();
      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: { remaining: 0, limit: 100, resetAt: Date.now() + 86_400_000 },
      });

      await expect(
        caller.chat.send({
          query: 'Hello',
          conversationId,
          turnId: crypto.randomUUID(),
        }),
      ).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });

      expect(await redis.get(chatInflightKey(conversationId))).toBeNull();
    });

    it('releases the lock when a downstream begin step throws (catch-all branch)', async () => {
      const userId = createTestUserId();
      const conversationId = createTestSessionId();
      const ctx = createTestContext({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: baseCredits,
      });
      const caller = appRouter.createCaller({
        ...ctx,
        entitlements: {
          ...ctx.entitlements,
          consume: () => Promise.reject(new Error('ledger unavailable')),
        },
      });

      await expect(
        caller.chat.send({
          query: 'Hello',
          conversationId,
          turnId: crypto.randomUUID(),
        }),
      ).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });

      expect(await redis.get(chatInflightKey(conversationId))).toBeNull();
    });

    describe('data source selection', () => {
      it('drops unowned and unknown ids, carrying only the validated set', async () => {
        const userId = createTestUserId();
        const otherUserId = createTestUserId();
        const conversationId = createTestSessionId();
        const turnId = crypto.randomUUID();

        const mine = await seedSource(userId, 'Mine');
        const theirs = await seedSource(otherUserId, 'Theirs');
        const neverExisted = crypto.randomUUID();

        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        const result = await caller.chat.send({
          query: 'Hello there',
          conversationId,
          turnId,
          dataSourceIds: [mine.id, theirs.id, neverExisted],
        });

        expect(result).toEqual({ status: 'accepted', turnId });

        const payload = await jobPayload(conversationId, turnId);
        expect(payload?.dataSources).toEqual([mine]);
      });

      it('proceeds with an empty scope when every id is dropped', async () => {
        const userId = createTestUserId();
        const conversationId = createTestSessionId();
        const turnId = crypto.randomUUID();

        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        const result = await caller.chat.send({
          query: 'Hello there',
          conversationId,
          turnId,
          dataSourceIds: [crypto.randomUUID(), crypto.randomUUID()],
        });

        expect(result).toEqual({ status: 'accepted', turnId });

        const payload = await jobPayload(conversationId, turnId);
        expect(payload?.dataSources).toEqual([]);
      });

      it('carries every id when the caller owns them all', async () => {
        const userId = createTestUserId();
        const conversationId = createTestSessionId();
        const turnId = crypto.randomUUID();

        const first = await seedSource(userId, 'Work');
        const second = await seedSource(userId, 'Personal');

        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        await caller.chat.send({
          query: 'Hello there',
          conversationId,
          turnId,
          dataSourceIds: [first.id, second.id],
        });

        const payload = await jobPayload(conversationId, turnId);
        expect(payload?.dataSources).toEqual([first, second]);
      });

      it('defaults to an unscoped Turn when the caller sends no selection', async () => {
        const userId = createTestUserId();
        const conversationId = createTestSessionId();
        const turnId = crypto.randomUUID();

        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        await caller.chat.send({ query: 'Hello', conversationId, turnId });

        const payload = await jobPayload(conversationId, turnId);
        expect(payload?.dataSources).toEqual([]);
      });
    });
  });

  describe('inflightTurn (resume probe)', () => {
    it('reports the in-flight turnId while a Turn is generating', async () => {
      const userId = createTestUserId();
      const conversationId = createTestSessionId();
      const turnId = crypto.randomUUID();
      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: baseCredits,
      });

      await caller.chat.send({ query: 'Hello', conversationId, turnId });

      expect(await caller.chat.inflightTurn({ conversationId })).toEqual({
        turnId,
      });
    });

    it('reports null when no Turn is in flight', async () => {
      const userId = createTestUserId();
      const conversationId = createTestSessionId();
      await createTestChat({ userId, sessionId: conversationId });
      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: baseCredits,
      });

      expect(await caller.chat.inflightTurn({ conversationId })).toEqual({
        turnId: null,
      });
    });
  });

  describe('stop', () => {
    it('publishes the abort signal keyed by the in-flight turnId', async () => {
      const userId = createTestUserId();
      const conversationId = createTestSessionId();
      const turnId = crypto.randomUUID();
      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: baseCredits,
      });

      await caller.chat.send({ query: 'Hello', conversationId, turnId });
      const result = await caller.chat.stop({ conversationId });

      expect(result).toEqual({ status: 'stopped', turnId });
      expect(await redis.get(chatAbortKey(conversationId))).toBe(turnId);
    });

    it('is a no-op when no Turn is in flight', async () => {
      const userId = createTestUserId();
      const conversationId = createTestSessionId();
      await createTestChat({ userId, sessionId: conversationId });
      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: baseCredits,
      });

      expect(await caller.chat.stop({ conversationId })).toEqual({
        status: 'notInflight',
      });
    });
  });

  describe('reconcileTurn', () => {
    it('refunds once; the guard makes the second call a no-op', async () => {
      const userId = createTestUserId();
      const conversationId = createTestSessionId();
      const turnId = crypto.randomUUID();
      await createTestChat({ userId, sessionId: conversationId });
      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: baseCredits,
      });

      const first = await caller.chat.reconcileTurn({ conversationId, turnId });
      expect(first).toEqual({ refunded: true });
      expect(await redis.get(chatRefundedKey(turnId))).toBe('1');

      const second = await caller.chat.reconcileTurn({
        conversationId,
        turnId,
      });
      expect(second).toEqual({ refunded: false });
    });

    it('clears the in-flight lock and deletes the Stream key', async () => {
      const userId = createTestUserId();
      const conversationId = createTestSessionId();
      const turnId = crypto.randomUUID();
      await createTestChat({ userId, sessionId: conversationId });
      const caller = createCaller({
        userId,
        role: 'user',
        tier: 'Basic',
        credits: baseCredits,
      });

      await redis.set(chatInflightKey(conversationId), turnId);
      await redis.xAdd(chatStreamKey(conversationId), '*', {
        chunk: 'partial',
      });

      await caller.chat.reconcileTurn({ conversationId, turnId });

      expect(await redis.get(chatInflightKey(conversationId))).toBeNull();
      expect(
        await redis.xRange(chatStreamKey(conversationId), '-', '+'),
      ).toHaveLength(0);
    });
  });

  describe('dataSources', () => {
    describe('list', () => {
      it("omits another user's Source", async () => {
        const userId = createTestUserId();
        const otherUserId = createTestUserId();
        const mine = await seedSource(userId, 'Mine');
        await seedSource(otherUserId, 'Theirs');

        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        expect(await caller.chat.dataSources.list()).toMatchObject([mine]);
      });
    });

    describe('documentCounts', () => {
      it("counts Documents per Source and omits another user's", async () => {
        const userId = createTestUserId();
        const otherUserId = createTestUserId();
        const work = await seedSource(userId, 'Work');
        const personal = await seedSource(userId, 'Personal');
        const theirs = await seedSource(otherUserId, 'Theirs');

        await seedDocument(userId, work.id, 'notes.txt');
        await seedDocument(userId, work.id, 'plan.txt');
        await seedDocument(userId, personal.id, 'recipes.txt');
        await seedDocument(otherUserId, theirs.id, 'secrets.txt');

        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        const counts = await caller.chat.dataSources.documentCounts();

        expect(byDataSourceId(counts)).toEqual(
          byDataSourceId([
            { dataSourceId: work.id, documentCount: 2 },
            { dataSourceId: personal.id, documentCount: 1 },
          ]),
        );
      });

      it('omits a Source holding no Documents rather than reporting zero', async () => {
        const userId = createTestUserId();
        await seedSource(userId, 'Empty');

        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        expect(await caller.chat.dataSources.documentCounts()).toEqual([]);
      });
    });

    describe('create', () => {
      it('creates under the caller as owner, at the client-minted id', async () => {
        const userId = createTestUserId();
        sourceOwners.push(userId);
        const id = crypto.randomUUID();

        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        const created = await caller.chat.dataSources.create({
          id,
          name: 'From the composer',
        });

        expect(created).toMatchObject({
          id,
          ownerId: userId,
          name: 'From the composer',
        });
      });
    });

    describe('records', () => {
      it('returns the empty list for a Conversation with no Turn yet', async () => {
        const userId = createTestUserId();
        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        expect(
          await caller.chat.dataSources.records({
            conversationId: createTestSessionId(),
          }),
        ).toEqual([]);
      });

      it("rejects reading another user's Conversation", async () => {
        const userId = createTestUserId();
        const otherUserId = createTestUserId();
        const conversationId = createTestSessionId();
        await createTestChat({
          userId: otherUserId,
          sessionId: conversationId,
        });

        const caller = createCaller({
          userId,
          role: 'user',
          tier: 'Basic',
          credits: baseCredits,
        });

        await expect(
          caller.chat.dataSources.records({ conversationId }),
        ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      });
    });
  });
});
