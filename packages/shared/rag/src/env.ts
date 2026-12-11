import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod/v4';

import {
  jsonEnv,
  readEnv,
  resolveAppEnv,
  webappSchema,
  withProfiles,
} from '@acme/env';

import { RAG_DEVELOPMENT_PROFILE } from './development-profile';

const appEnv = resolveAppEnv(process.env.APP_ENV);

/** `z.coerce.boolean()` parses `'false'` as `true`; booleans use `jsonEnv`. */
export const env = createEnv({
  clientPrefix: 'NEXT_PUBLIC_',
  client: {},
  shared: {
    NODE_ENV: z.enum(['development', 'production', 'test']),
    NEXT_PUBLIC_WEBAPP: webappSchema,
  },
  server: {
    DB_VECTOR_NAME: z.string().nonempty(),
    CHUNK_SIZE: z.coerce.number().int().positive(),
    CHUNK_OVERLAP: z.coerce.number().int().nonnegative(),
    MEMORY_LAST_MESSAGES: z.coerce.number().int().positive(),
    MEMORY_SEMANTIC_RECALL: jsonEnv(z.boolean()),
    MEMORY_TITLE_WORD_CAP: z.coerce.number().int().positive(),
    MAX_DATA_SOURCES_PER_USER: z.coerce.number().int().positive(),
    MAX_DOCUMENTS_PER_DATA_SOURCE: z.coerce.number().int().positive(),
    // Chunks retrieved per vector-query tool call, flat over the union of the
    // selected Sources. Server-pinned so the number is ours: it sits in Mastra's
    // tool input schema unconditionally, so with no server value the *model*
    // authors it on every call.
    RETRIEVAL_TOP_K: z.coerce.number().int().positive(),
  },
  createFinalSchema: (shape) =>
    withProfiles(shape, appEnv, {
      default: { ...RAG_DEVELOPMENT_PROFILE, NODE_ENV: 'development' },
      staging: {},
      production: {},
    }),
  runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_WEBAPP: process.env.NEXT_PUBLIC_WEBAPP,
    DB_VECTOR_NAME: readEnv('DB_VECTOR_NAME'),
    CHUNK_SIZE: readEnv('CHUNK_SIZE'),
    CHUNK_OVERLAP: readEnv('CHUNK_OVERLAP'),
    MEMORY_LAST_MESSAGES: readEnv('MEMORY_LAST_MESSAGES'),
    MEMORY_SEMANTIC_RECALL: readEnv('MEMORY_SEMANTIC_RECALL'),
    MEMORY_TITLE_WORD_CAP: readEnv('MEMORY_TITLE_WORD_CAP'),
    MAX_DATA_SOURCES_PER_USER: readEnv('MAX_DATA_SOURCES_PER_USER'),
    MAX_DOCUMENTS_PER_DATA_SOURCE: readEnv('MAX_DOCUMENTS_PER_DATA_SOURCE'),
    RETRIEVAL_TOP_K: readEnv('RETRIEVAL_TOP_K'),
  },
  emptyStringAsUndefined: true,
});
