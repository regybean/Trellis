import { backendProject } from '@acme/test-utils/vitest';

export default backendProject({
  webapp: 'subscriptions_test',
  redisDb: '5',
  globalSetup: './src/tests/backend/global-setup.ts',
});
