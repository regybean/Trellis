import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod/v4';

import { resolveAppEnv, withProfiles } from '@acme/env';

const appEnv = resolveAppEnv(process.env.APP_ENV);

function trpcEnv() {
  return createEnv({
    clientPrefix: 'NEXT_PUBLIC_',
    client: {},
    shared: {
      NODE_ENV: z.enum(['development', 'production', 'test']),
    },
    createFinalSchema: (shape) =>
      withProfiles(shape, appEnv, {
        default: { NODE_ENV: 'development' },
        staging: {},
        production: {},
      }),
    runtimeEnv: {
      NODE_ENV: process.env.NODE_ENV,
    },
    emptyStringAsUndefined: true,
  });
}

export const env = trpcEnv();
