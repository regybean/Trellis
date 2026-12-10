import { pgSchema } from 'drizzle-orm/pg-core';

// See @acme/rag ADR 0001.
export const appSchema = pgSchema(
  // eslint-disable-next-line no-restricted-properties
  process.env.NEXT_PUBLIC_WEBAPP ?? 'tanstack_start',
);
