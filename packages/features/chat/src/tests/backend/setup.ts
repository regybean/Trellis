import { afterEach, beforeEach, vi } from 'vitest';

import { chatAgent } from '../../api/services/chat-agent';
import {
  chatModelStub,
  embedModelStub,
  respondWith,
} from './utils/provider-stubs';
import { cleanupTestData } from './utils/test-context';

vi.mock('server-only', () => ({}));

export {
  chatModelStub,
  embedModelStub,
  respondWith,
} from './utils/provider-stubs';

vi.mock('@acme/models', async () => {
  const [stubs, ragTesting] = await Promise.all([
    import('./utils/provider-stubs'),
    import('@acme/rag/testing'),
  ]);
  return ragTesting.fakeModelsModule({
    chatModel: stubs.chatModelStub,
    embedModel: stubs.embedModelStub,
  });
});

type AgentStreamResult = Awaited<ReturnType<typeof chatAgent.stream>>;

function asAgentStream(textStream: AsyncIterable<string>) {
  return { textStream } as unknown as AgentStreamResult;
}

export function fakeAgentStream(chunks: string[]) {
  return asAgentStream(
    (async function* () {
      for (const chunk of chunks) yield await Promise.resolve(chunk);
    })(),
  );
}

export function throwingAgentStream(chunks: string[], error: Error) {
  return asAgentStream(
    (async function* () {
      for (const chunk of chunks) yield await Promise.resolve(chunk);
      throw error;
    })(),
  );
}

const DEFAULT_STREAM_CHUNKS = [
  'Test ',
  'response ',
  'from ',
  'mocked ',
  'LLM.',
];

beforeEach(() => {
  vi.spyOn(chatAgent, 'stream').mockResolvedValue(
    fakeAgentStream(DEFAULT_STREAM_CHUNKS),
  );
});

afterEach(async () => {
  respondWith(null);
  chatModelStub.doStreamCalls.length = 0;
  embedModelStub.doEmbedCalls.length = 0;

  try {
    await cleanupTestData();
  } catch {
    // Ignore cleanup errors (DB might not be connected in some test scenarios)
  }
});
