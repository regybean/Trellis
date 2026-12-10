import { backendProject } from '@acme/test-utils/vitest';

export default backendProject({
  webapp: 'chat_test',
  redisDb: '2',
  globalSetup: './src/tests/backend/global-setup.ts',
  setupFiles: ['./src/tests/backend/setup.ts'],
});
