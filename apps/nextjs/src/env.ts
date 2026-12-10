import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod/v4';

import { betterAuthEnv } from '@acme/auth/env';
import { billingEnv } from '@acme/billing/env';
import { chatEnv } from '@acme/chat/env';
import { readEnv, resolveAppEnv, withProfiles } from '@acme/env';
import { ingestEnv } from '@acme/ingest/env';

export const appEnv = resolveAppEnv(process.env.APP_ENV);

// @acme/env ADR 0001
export const env = createEnv({
  clientPrefix: 'NEXT_PUBLIC_',
  extends: [chatEnv(), ingestEnv(), billingEnv(), betterAuthEnv()],
  server: {
    BETTER_AUTH_URL: z.url(),
  },
  client: {},
  createFinalSchema: (shape) =>
    withProfiles(shape, appEnv, {
      default: { BETTER_AUTH_URL: 'http://localhost:3000' },
      // @acme/env ADR 0003
      staging: { BETTER_AUTH_URL: undefined },
      production: { BETTER_AUTH_URL: undefined },
    }),
  runtimeEnv: {
    BETTER_AUTH_URL: readEnv('BETTER_AUTH_URL'),
  },
});
