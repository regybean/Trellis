import type { Config } from 'drizzle-kit';

import { DRIZZLE_CASING } from '@acme/db';
import { env } from '@acme/db/env';

export default {
  dialect: 'postgresql',
  schema: './src/server/db/schema.ts',
  // See packages/platform/env/docs/adr/0001-one-env-factory-per-slice.md
  dbCredentials: {
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    ssl: false,
  },
  schemaFilter: [process.env.NEXT_PUBLIC_WEBAPP ?? 'tanstack_slim'],
  tablesFilter: ['*'],
  out: './migrations/db',
  casing: DRIZZLE_CASING,
  verbose: true,
  strict: true,
} satisfies Config;
