/* eslint-disable no-restricted-properties */
import { pgSchema } from 'drizzle-orm/pg-core';

// @acme/rag ADR 0001
export const appSchema = pgSchema(process.env.NEXT_PUBLIC_WEBAPP ?? 'nextjs');
