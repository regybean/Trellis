import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod/v4';

import { jsonEnv, readEnv, resolveAppEnv, withProfiles } from '@acme/env';

const appEnv = resolveAppEnv(process.env.APP_ENV);

export const env = createEnv({
  clientPrefix: 'NEXT_PUBLIC_',
  client: {},
  server: {
    CREDIT_LIMITS: jsonEnv(
      z.record(z.string(), z.coerce.number().int().positive()),
    ),
    DEFAULT_LIMIT: z.coerce.number().int().positive(),
  },
  createFinalSchema: (shape) =>
    withProfiles(shape, appEnv, {
      default: {
        CREDIT_LIMITS: { Basic: 250, Standard: 350, Pro: 1600 },
        DEFAULT_LIMIT: 250,
      },
      staging: {},
      production: {},
    }),
  runtimeEnv: {
    CREDIT_LIMITS: readEnv('CREDIT_LIMITS'),
    DEFAULT_LIMIT: readEnv('DEFAULT_LIMIT'),
  },
  emptyStringAsUndefined: true,
});
