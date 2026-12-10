import { backendProject } from '@acme/test-utils/vitest';

export default backendProject({
  webapp: 'redis_test',
  redisDb: '6',
  globalSetup: './src/tests/backend/global-setup.ts',
});
