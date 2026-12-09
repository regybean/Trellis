import { createEnv } from '@t3-oss/env-core';

import { chatEnv } from '@acme/chat/env';
import { resolveAppEnv } from '@acme/env';
import { ingestEnv } from '@acme/ingest/env';

export const appEnv = resolveAppEnv(process.env.APP_ENV);

// See packages/platform/env/docs/adr/0001-one-env-factory-per-slice.md
export const env = createEnv({
  clientPrefix: 'NEXT_PUBLIC_',
  extends: [chatEnv(), ingestEnv()],
  server: {},
  client: {},
  runtimeEnv: {},
});
