import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createDataSource, deleteDataSource } from '@acme/rag/server';

import { chatAgent } from '../../../../api/services/chat-agent';
import { createConversation } from '../../../../api/services/chat-memory';
import { streamScopedTurn } from '../../../../api/services/chat-turn-stream';
import { chatModelStub, embedModelStub, respondWith } from '../../setup';
import { createTestSessionId, createTestUserId } from '../../utils/fixtures';

type StreamResult = Awaited<ReturnType<typeof chatModelStub.doStream>>;
type StreamPart =
  StreamResult['stream'] extends ReadableStream<infer Part> ? Part : never;

const USAGE = {
  inputTokens: {
    total: 1,
    noCache: 1,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

function streamOf(parts: StreamPart[]): StreamResult {
  return {
    stream: new ReadableStream<StreamPart>({
      start(controller) {
        for (const part of parts) controller.enqueue(part);
        controller.close();
      },
    }),
  };
}

function answersOnce(): StreamResult {
  return streamOf([
    { type: 'stream-start', warnings: [] },
    { type: 'text-start', id: '0' },
    { type: 'text-delta', id: '0', delta: 'Answered.' },
    { type: 'text-end', id: '0' },
    {
      type: 'finish',
      finishReason: { unified: 'stop', raw: 'stop' },
      usage: USAGE,
    },
  ]);
}

function alwaysRetrieves(): StreamResult {
  return streamOf([
    { type: 'stream-start', warnings: [] },
    {
      type: 'tool-call',
      toolCallId: crypto.randomUUID(),
      toolName: 'vectorQuery',
      input: JSON.stringify({ queryText: 'anything at all', topK: 1 }),
    },
    {
      type: 'finish',
      finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
      usage: USAGE,
    },
  ]);
}

function toolsOffered() {
  const [firstCall] = chatModelStub.doStreamCalls;
  if (!firstCall) {
    throw new Error('the Turn never reached the provider');
  }
  return (firstCall.tools ?? []).map((tool) => tool.name);
}

describe('streamScopedTurn (integration)', () => {
  let created: { ownerId: string; id: string }[] = [];
  let userId = '';
  let conversationId = '';

  beforeEach(async () => {
    userId = createTestUserId();
    conversationId = createTestSessionId();
    created = [];

    await createConversation(conversationId, userId);
  });

  afterEach(async () => {
    for (const source of created) {
      await deleteDataSource(source);
    }
    created = [];
  });

  async function seedSource(name: string) {
    const source = await createDataSource({
      ownerId: userId,
      id: crypto.randomUUID(),
      name,
    });
    created.push({ ownerId: userId, id: source.id });
    return source.id;
  }

  async function deleteSource(id: string) {
    await deleteDataSource({ ownerId: userId, id });
    created = created.filter((source) => source.id !== id);
  }

  async function runTurn(dataSourceIds: string[], responder = answersOnce) {
    // Undo the suite-wide `chatAgent.stream` stub: this file is the one that
    // needs the agent to actually run, or nothing reaches the provider.
    // Calling `vi.spyOn` on an already-spied method hands back the SAME spy
    // the shared setup installed, so restoring it puts the real implementation
    // back.
    vi.spyOn(chatAgent, 'stream').mockRestore();
    respondWith(responder);

    const result = await streamScopedTurn({
      conversationId,
      userId,
      query: 'What do my notes say?',
      dataSourceIds,
    });

    let text = '';
    for await (const chunk of result.textStream) text += chunk;
    return text;
  }

  it('offers the model no tool at all when the validated scope is empty', async () => {
    await runTurn([]);

    expect(toolsOffered()).toEqual([]);
  });

  it('computes no query embedding when the validated scope is empty', async () => {
    await runTurn([]);

    expect(embedModelStub.doEmbedCalls).toHaveLength(0);
  });

  it('offers the retrieval tool when the validated scope is non-empty', async () => {
    await seedSource('Work');

    await runTurn([await seedSource('Notes')]);

    expect(toolsOffered()).toContain('vectorQuery');
  });

  it('drops a Source deleted after the send and still answers', async () => {
    const doomed = await seedSource('Temporary');
    await deleteSource(doomed);

    await expect(runTurn([doomed])).resolves.toBe('Answered.');
    expect(toolsOffered()).toEqual([]);
  });

  it('keeps the surviving Sources when only some of the selection was deleted', async () => {
    const kept = await seedSource('Work');
    const doomed = await seedSource('Temporary');
    await deleteSource(doomed);

    await runTurn([kept, doomed]);

    expect(toolsOffered()).toContain('vectorQuery');
  });

  it('stops the Turn at the pinned step budget rather than an inherited one', async () => {
    const mine = await seedSource('Work');

    await runTurn([mine], alwaysRetrieves);

    expect(chatModelStub.doStreamCalls).toHaveLength(5);
  });
});
