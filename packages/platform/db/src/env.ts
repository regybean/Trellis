import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod/v4';

import {
  readEnv,
  resolveAppEnv,
  shouldSkipEnvValidation,
  withProfiles,
} from '@acme/env';

import { DB_DEVELOPMENT_PROFILE } from './development-profile';

const appEnv = resolveAppEnv(process.env.APP_ENV);

export const env = createEnv({
  clientPrefix: 'NEXT_PUBLIC_',
  client: {},
  server: {
    DB_HOST: z.string().nonempty(),
    DB_PORT: z.coerce.number().int().positive(),
    DB_USER: z.string().nonempty(),
    DB_NAME: z.string().nonempty(),
    DB_PASSWORD: z.string().nonempty(),
  },
  createFinalSchema: (shape) =>
    withProfiles(shape, appEnv, {
      default: DB_DEVELOPMENT_PROFILE,
      staging: { DB_HOST: undefined },
      production: { DB_HOST: undefined },
    }),
  runtimeEnv: {
    DB_HOST: readEnv('DB_HOST'),
    DB_PORT: readEnv('DB_PORT'),
    DB_USER: readEnv('DB_USER'),
    DB_NAME: readEnv('DB_NAME'),
    // When this run cannot supply secrets (lint / the Next production build,
    // which builds with a real `APP_ENV` — see `shouldSkipEnvValidation`) there
    // is no password and none is needed: no query runs. But Mastra's
    // `PgVector`/`PostgresStore` validate a non-empty password in their
    // *constructor*, which the Next build triggers by importing the chat route
    // to collect page data. Stub it in that case so construction succeeds;
    // runtime and vitest never skip, so the real secret is still enforced
    // there.
    DB_PASSWORD:
      readEnv('DB_PASSWORD') ??
      (shouldSkipEnvValidation() ? 'skip-validation-stub' : undefined),
  },
  emptyStringAsUndefined: true,
});
