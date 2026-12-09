import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod/v4';

import { readEnv, resolveAppEnv, withProfiles } from '@acme/env';

const appEnv = resolveAppEnv(process.env.APP_ENV);

export const env = createEnv({
  clientPrefix: 'NEXT_PUBLIC_',
  client: {},
  shared: {
    NODE_ENV: z.enum(['development', 'production', 'test']),
  },
  server: {
    // See packages/shared/notifications/docs/adr/0001-notifications-seam.md
    NOTIFICATION_TTL: z.coerce.number().int().positive(),
    POLL_MIN_MS: z.coerce.number().int().positive(),
    POLL_MAX_MS: z.coerce.number().int().positive(),
  },
  createFinalSchema: (shape) =>
    withProfiles(shape, appEnv, {
      default: {
        NODE_ENV: 'development',
        NOTIFICATION_TTL: 3600,
        POLL_MIN_MS: 100,
        POLL_MAX_MS: 1000,
      },
      staging: {},
      production: {},
    }),
  runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    NOTIFICATION_TTL: readEnv('NOTIFICATION_TTL'),
    POLL_MIN_MS: readEnv('POLL_MIN_MS'),
    POLL_MAX_MS: readEnv('POLL_MAX_MS'),
  },
  emptyStringAsUndefined: true,
});
