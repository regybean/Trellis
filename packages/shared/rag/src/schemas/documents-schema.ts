import { sql } from 'drizzle-orm';
import { jsonb, pgSchema, serial, text, vector } from 'drizzle-orm/pg-core';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';

import { env as modelsEnv } from '@acme/models/env';

import { env } from '../env';

export const EMBED_DIMENSIONS = modelsEnv.MODELS_EMBED.dimensions;

export const KNOWLEDGE_BASE_TABLE = 'mastra_documents';

export interface DocumentMetadata {
  text: string;
  file_name: string;
  upload_timestamp: number;
  chunk_size: number;
  parser: string;
  owner_id: string;
  data_source_id: string;
}

type ScopeKeys = {
  [K in keyof Pick<DocumentMetadata, 'owner_id' | 'data_source_id'>]: K;
};

export const SCOPE_KEYS: ScopeKeys = {
  owner_id: 'owner_id',
  data_source_id: 'data_source_id',
};

export const ragSchema = pgSchema(env.NEXT_PUBLIC_WEBAPP);

// See ../../docs/adr/0001-mastra-rag-and-memory.md
export const documents = ragSchema.table(KNOWLEDGE_BASE_TABLE, {
  id: serial('id').primaryKey(),
  vectorId: text('vector_id').notNull().unique(),
  embedding: vector('embedding', { dimensions: EMBED_DIMENSIONS }),
  metadata: jsonb('metadata').$type<DocumentMetadata>(),
});

export const metadataField = (key: keyof DocumentMetadata) => {
  const quotedKey = `'${key}'`;
  return sql<string>`(${documents.metadata} ->> ${sql.raw(quotedKey)})`;
};

export const documentMetadataSchema = z.object({
  text: z.string(),
  file_name: z.string(),
  upload_timestamp: z.number(),
  chunk_size: z.number(),
  parser: z.string(),
  [SCOPE_KEYS.owner_id]: z.string().min(1),
  [SCOPE_KEYS.data_source_id]: z.uuid(),
});

export const selectDocumentSchema = createSelectSchema(documents, {
  id: z.number(),
  vectorId: z.string(),
  embedding: z.array(z.number()).nullable(),
  metadata: documentMetadataSchema.nullable(),
});

export type SelectDocument = z.infer<typeof selectDocumentSchema>;
