import { backendProject } from '@acme/test-utils/vitest';

export default backendProject({
  webapp: 'ingest_test',
  redisDb: '4',
  globalSetup: './src/tests/backend/global-setup.ts',
  setupFiles: ['./src/tests/backend/setup.ts'],
});
