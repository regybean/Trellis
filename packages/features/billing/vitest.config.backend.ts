import { defineConfig, mergeConfig } from 'vitest/config';

import { backendProject } from '@acme/test-utils/vitest';

export default mergeConfig(
  backendProject({
    webapp: 'billing_test',
    redisDb: '1',
    globalSetup: './src/tests/backend/global-setup.ts',
    setupFiles: ['./src/tests/backend/setup.ts'],
  }),
  defineConfig({
    test: {
      mockReset: false,
      isolate: true,
    },
  }),
);
