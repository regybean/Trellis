import { backendProject } from '@acme/test-utils/vitest';

export default backendProject({
  webapp: 'testing',
  redisDb: '5',
  globalSetup: './src/tests/backend/global-setup.ts',
  setupFiles: ['./src/tests/backend/setup.ts'],
});
