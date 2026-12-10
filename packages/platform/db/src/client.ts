import { drizzle } from 'drizzle-orm/postgres-js';

import { DRIZZLE_CASING } from './casing';
import { env } from './env';

export function createDb({
  database = env.DB_NAME,
}: { database?: string } = {}) {
  return drizzle({
    casing: DRIZZLE_CASING,
    connection: {
      host: env.DB_HOST,
      port: env.DB_PORT,
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      database,
    },
  });
}
