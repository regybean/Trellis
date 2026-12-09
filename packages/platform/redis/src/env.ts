import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod/v4';

import { readEnv, resolveAppEnv, webappSchema, withProfiles } from '@acme/env';

import { REDIS_DEVELOPMENT_PROFILE } from './development-profile';

const appEnv = resolveAppEnv(process.env.APP_ENV);

export const env = createEnv({
  clientPrefix: 'NEXT_PUBLIC_',
  client: {},
  shared: {
    NODE_ENV: z.enum(['development', 'production', 'test']),
    NEXT_PUBLIC_WEBAPP: webappSchema,
  },
  server: {
    REDIS_URL: z.url(),
  },
  createFinalSchema: (shape) =>
    withProfiles(shape, appEnv, {
      default: { ...REDIS_DEVELOPMENT_PROFILE, NODE_ENV: 'development' },
      staging: { REDIS_URL: undefined },
      production: { REDIS_URL: undefined },
    }),
  runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_WEBAPP: process.env.NEXT_PUBLIC_WEBAPP,
    REDIS_URL: readEnv('REDIS_URL'),
  },
  emptyStringAsUndefined: true,
});
