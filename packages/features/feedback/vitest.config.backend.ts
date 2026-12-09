import { backendProject } from '@acme/test-utils/vitest';

export default backendProject({
  webapp: 'feedback_test',
  redisDb: '3',
  globalSetup: './src/tests/backend/global-setup.ts',
  setupFiles: ['./src/tests/backend/setup.ts'],
});
