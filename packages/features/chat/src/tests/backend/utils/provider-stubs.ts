import { MockLanguageModelV3 } from 'ai/test';

import { fakeEmbedModel } from '@acme/rag/testing';

type Streamed = Awaited<ReturnType<MockLanguageModelV3['doStream']>>;

let response: (() => Streamed) | null = null;

/**
 * Arm responses via `respondWith`; reassigning `doStream` drops the
 * `doStreamCalls` recorder.
 */
export const chatModelStub = new MockLanguageModelV3({
  doStream: () => {
    if (!response) {
      throw new Error(
        'The chat provider was called with no response configured. Either the test meant to stream through the chatAgent.stream stub, or it needs respondWith(...).',
      );
    }
    return Promise.resolve(response());
  },
});

export const embedModelStub = fakeEmbedModel();

export function respondWith(next: (() => Streamed) | null) {
  response = next;
}
