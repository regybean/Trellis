import { z } from 'zod/v4';

/**
 * `NEXT_PUBLIC_WEBAPP`: per-app identity naming the Postgres schema, Redis
 * namespace and BullMQ queue prefix, so it must be a valid Postgres identifier.
 */
export const webappSchema = z
  .string()
  .regex(
    /^[a-z][a-z0-9_]*$/,
    'NEXT_PUBLIC_WEBAPP must be a valid Postgres identifier: lowercase letter then lowercase/digits/underscores',
  );
