import { inject } from 'vitest';

import { hydrateEnv } from './env-hydration';

const resolved = hydrateEnv({
  infraEnv: inject('infraEnv'),
  // eslint-disable-next-line turbo/no-undeclared-env-vars
  redisDb: process.env.TEST_REDIS_DB,
});

for (const [key, value] of Object.entries(resolved)) {
  process.env[key] = value;
}
