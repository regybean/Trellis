import { MockEmbeddingModelV3 } from 'ai/test';
import { beforeEach, vi } from 'vitest';

import {
  deleteFilesFromS3,
  downloadFileFromS3,
  generatePresignedUploadUrl,
} from '../../utils/s3-client';

vi.mock('server-only', () => ({}));

vi.mock('../../utils/s3-client');

const EMBED_DIMENSIONS = 768;

// `vi.mock` keys the registry on the RESOLVED module id, resolved from the file
// that calls it — this setup file, inside @acme/ingest. Under pnpm's strict
// node_modules a package can only resolve what it declares, and ingest declared
// no `@acme/models`: there was no `node_modules/@acme/models` symlink here to
// resolve through. Vitest does not fail on an unresolvable mock path — it
// registers the literal string instead, which never matches the id @acme/rag's
// `document-uploader.ts` resolves the same specifier to
// (`packages/shared/models/src/index.ts`). The mock silently no-op'd and
// `uploadDoc` embedded against a real Ollama on localhost:11434, which the dev
// compose stack happened to be serving — so the suite passed for the wrong
// reason. The fix is the `@acme/models` devDependency in package.json: with the
// symlink present both packages resolve to the same realpath, one module id,
// one mock.
vi.mock('@acme/models', () => ({
  chatModel: {},
  titleModel: {},
  embedModel: new MockEmbeddingModelV3({
    doEmbed: ({ values }: { values: string[] }) =>
      Promise.resolve({
        embeddings: values.map(() =>
          Array.from({ length: EMBED_DIMENSIONS }, () => 0.1),
        ),
        warnings: [],
      }),
  }),
  embedProviderOptions: vi.fn().mockReturnValue({}),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(generatePresignedUploadUrl).mockResolvedValue(
    'https://s3.test/upload',
  );
  vi.mocked(downloadFileFromS3).mockResolvedValue({
    buffer: Buffer.from('Default test content worth chunking and embedding.'),
    contentType: 'text/plain',
  });
  vi.mocked(deleteFilesFromS3).mockImplementation(() => Promise.resolve());
});
