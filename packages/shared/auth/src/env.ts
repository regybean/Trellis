import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod/v4';

import { readEnv, resolveAppEnv, secretsOnly } from '@acme/env';

const appEnv = resolveAppEnv(process.env.APP_ENV);

export function betterAuthEnv() {
  return createEnv({
    clientPrefix: 'NEXT_PUBLIC_',
    client: {},
    server: {
      BETTER_AUTH_SECRET: z.string().nonempty(),
    },
    createFinalSchema: secretsOnly(appEnv),
    runtimeEnv: {
      BETTER_AUTH_SECRET: readEnv('BETTER_AUTH_SECRET'),
    },
    emptyStringAsUndefined: true,
  });
}
