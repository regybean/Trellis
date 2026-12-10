import { defineConfig, mergeConfig } from 'vitest/config';

import baseConfig from '@acme/vitest-config/base';

export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      name: 'backend',
      environment: 'node',
      include: ['src/tests/backend/**/*.test.ts'],
      testTimeout: 900_000,
      hookTimeout: 900_000,
      pool: 'forks',
      maxWorkers: 1,
      isolate: false,
    },
  }),
);
