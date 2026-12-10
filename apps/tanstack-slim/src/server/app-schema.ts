/* eslint-disable no-restricted-properties */
import { pgSchema } from 'drizzle-orm/pg-core';

// See packages/shared/rag/docs/adr/0001-mastra-rag-and-memory.md
export const appSchema = pgSchema(
  process.env.NEXT_PUBLIC_WEBAPP ?? 'tanstack_slim',
);
