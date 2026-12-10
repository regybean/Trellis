import { backendProject } from '@acme/test-utils/vitest';

export default backendProject({
  webapp: 'auth_test',
  globalSetup: './src/tests/backend/global-setup.ts',
  setupFiles: ['./src/tests/backend/setup.ts'],
});
