import { PgVector } from '@mastra/pg';

import { env as dbEnv } from '@acme/db/env';

import { env } from './env';
import {
  EMBED_DIMENSIONS,
  KNOWLEDGE_BASE_TABLE,
} from './schemas/documents-schema';

export const indexName = KNOWLEDGE_BASE_TABLE;

export const RAG_SCHEMA = env.NEXT_PUBLIC_WEBAPP;

export const pgVector = new PgVector({
  id: 'rag-pg-vector',
  host: dbEnv.DB_HOST,
  port: dbEnv.DB_PORT,
  database: env.DB_VECTOR_NAME,
  user: dbEnv.DB_USER,
  password: dbEnv.DB_PASSWORD,
  schemaName: RAG_SCHEMA,
});

let indexReady: Promise<unknown> | null = null;

async function assertDimensionMatches() {
  const existing = await pgVector.listIndexes();
  if (!existing.includes(indexName)) return;

  const { dimension } = await pgVector.describeIndex({ indexName });
  if (dimension !== EMBED_DIMENSIONS) {
    throw new Error(
      `Knowledge-base index \`${indexName}\` exists at dimension ${dimension} ` +
        `but EMBED_DIMENSIONS=${EMBED_DIMENSIONS} — the embed model changed. ` +
        `Rebuild it: drop \`${RAG_SCHEMA}.${indexName}\` in the vector database, ` +
        `restart so it is recreated at boot, then re-upload the documents. ` +
        `There is no vector \`db:push\` — Mastra owns this table's DDL.`,
    );
  }
}

export function ensureVectorIndex() {
  indexReady ??= assertDimensionMatches()
    .then(() =>
      pgVector.createIndex({
        indexName,
        dimension: EMBED_DIMENSIONS,
        metric: 'cosine',
      }),
    )
    .catch((error: unknown) => {
      indexReady = null;
      throw error;
    });
  return indexReady;
}
