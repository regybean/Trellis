import { MockEmbeddingModelV3 } from 'ai/test';

import { EMBED_DIMENSIONS } from './schemas/documents-schema';

export const fakeEmbedModel = () =>
  new MockEmbeddingModelV3({
    doEmbed: ({ values }: { values: string[] }) =>
      Promise.resolve({
        embeddings: values.map(() =>
          Array.from({ length: EMBED_DIMENSIONS }, () => 0.1),
        ),
        warnings: [],
      }),
  });

export const fakeModelsModule = ({
  chatModel = {},
  titleModel = {},
  embedModel = fakeEmbedModel(),
}: {
  chatModel?: unknown;
  titleModel?: unknown;
  embedModel?: ReturnType<typeof fakeEmbedModel>;
} = {}) => ({
  chatModel,
  titleModel,
  embedModel,
  embedProviderOptions: () => ({}),
});
