import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createMockEntitlements } from '@acme/entitlements/testing';
import { createWorker, QUEUE_NAMES } from '@acme/queue';

import type { GenerationJob } from '../../../../api/services/chat-queue';
import type { TestContextOptions } from '../../utils/test-context';
import { appRouter } from '../../../../api/root';
import { createChatGenerationProcessor } from '../../../../api/services/chat-generation-processor';
import { _generationQueue } from '../../../../api/services/chat-queue';
import { drainChatStream } from '../../utils/drain-chat-stream';
import { createTestSessionId, createTestUserId } from '../../utils/fixtures';
import { createTestContext } from '../../utils/test-context';

const EXPECTED_TEXT = 'Test response from mocked LLM.';

const baseCredits = {
  remaining: 100,
  limit: 100,
  resetAt: Date.now() + 86_400_000,
};

function createCaller(opts: TestContextOptions) {
  return appRouter.createCaller(createTestContext(opts));
}

let worker: ReturnType<typeof createWorker<GenerationJob>>;

describe('generation worker (end-to-end via BullMQ)', () => {
  beforeAll(() => {
    worker = createWorker<GenerationJob>(
      QUEUE_NAMES.GENERATION,
      createChatGenerationProcessor(
        createMockEntitlements({
          tier: 'Basic',
          credits: baseCredits,
        }),
      ),
    );
  });

  afterAll(async () => {
    await worker.close();
  });

  beforeEach(async () => {
    await _generationQueue.obliterate({ force: true });
  });

  it('drains a sent Turn: deltas + done terminal, then the assistant Message persists', async () => {
    const userId = createTestUserId();
    const conversationId = createTestSessionId();
    const turnId = crypto.randomUUID();
    const caller = createCaller({
      userId,
      role: 'user',
      tier: 'Basic',
      credits: baseCredits,
    });

    const drained = new Promise<void>((resolve, reject) => {
      worker.once('completed', () => resolve());
      worker.once('failed', (_job, err) => reject(err));
    });

    const result = await caller.chat.send({
      query: 'Hello there',
      conversationId,
      turnId,
    });
    expect(result).toEqual({ status: 'accepted', turnId });

    await drained;

    const emitted = await drainChatStream(conversationId);
    const events = emitted.map((e) => e.event);

    const chunks = events.filter((e) => e.type === 'delta').map((e) => e.chunk);
    expect(chunks.join('')).toBe(EXPECTED_TEXT);

    const terminal = events.at(-1);
    if (terminal?.type !== 'done') {
      throw new Error(`expected a done terminal, got ${terminal?.type}`);
    }
    expect(terminal.messageId).toBeTruthy();

    const messages = await caller.chat.get({ sessionId: conversationId });
    const assistant = messages.filter((m) => m.role === 'assistant');
    expect(assistant).toHaveLength(1);
    expect(assistant[0]?.text).toBe(EXPECTED_TEXT);
  }, 30_000);
});
