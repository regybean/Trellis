import react from '@vitejs/plugin-react';
import { defineConfig, mergeConfig } from 'vitest/config';

import baseConfig from '@acme/vitest-config/base';

export const staticTestEnv = {
  NEXT_PUBLIC_WEBAPP: 'testing',
  APP_ENV: 'development',
  REDIS_URL: 'redis://localhost:6379',
  DB_PASSWORD: 'password123',
  BETTER_AUTH_SECRET: 'test-better-auth-secret-0123456789abcdef',
  BETTER_AUTH_URL: 'http://localhost:3000',
} satisfies Record<string, string>;

export const TEST_LAYERS = ['backend', 'frontend'] as const;

export type TestLayer = (typeof TEST_LAYERS)[number];

export const TEST_INCLUDE: Record<TestLayer, string> = {
  backend: 'src/tests/backend/**/*.test.ts',
  frontend: 'src/tests/frontend/**/*.test.{ts,tsx}',
};

interface BackendProjectOptions {
  /**
   * Dedicated Postgres schema for this suite (parallel cleanup isolation).
   * turbo runs feature backend suites concurrently against one shared database.
   * Also drives the per-app Redis key namespace.
   */
  webapp: string;
  /**
   * Dedicated Redis logical DB for this suite (parallel flushDb isolation).
   * Appended to the injected REDIS_URL by hydrate-env when set.
   */
  redisDb?: string;
  /** The package's own setup file(s), run after hydrate-env. */
  setupFiles?: string[];
  /**
   * Path to this suite's per-suite global-setup file, which imports its
   * `InfraDescriptor`s (as live objects) and hands them to `runInfraSetup`
   * (see ../docs/adr/0001-test-infra-owned-by-infra-package.md). Its presence
   * *is* the signal that the suite uses real
   * infra: hydrate-env is prepended to `setupFiles` and the container
   * global-setup runs. Omit for a suite whose externals are all mocked: no
   * containers, no hydration, so the tests run anywhere.
   */
  globalSetup?: string;
}

export function backendProject({
  webapp,
  redisDb,
  setupFiles = [],
  globalSetup,
}: BackendProjectOptions) {
  // `vitest list` runs globalSetup, so merely *printing* test names would start
  // this suite's testcontainers and push a schema. Collection needs neither:
  // dropping globalSetup drops hydrate-env with it, and every reachable env.ts
  // still validates against `staticTestEnv`. `pnpm test:inventory` sets this;
  // nothing that runs tests does.
  const listOnly = process.env.VITEST_LIST_ONLY !== undefined;
  const hasInfra = globalSetup !== undefined && !listOnly;
  return mergeConfig(
    baseConfig,
    defineConfig({
      test: {
        name: 'backend',
        environment: 'node',
        env: {
          ...staticTestEnv,
          NEXT_PUBLIC_WEBAPP: webapp,
          ...(redisDb ? { TEST_REDIS_DB: redisDb } : {}),
        },
        include: [TEST_INCLUDE.backend],
        setupFiles: hasInfra
          ? ['@acme/test-utils/hydrate-env', ...setupFiles]
          : setupFiles,
        ...(hasInfra && globalSetup ? { globalSetup: [globalSetup] } : {}),
        testTimeout: 60_000,
        hookTimeout: 60_000,
        pool: 'forks',
        maxWorkers: 1,
        isolate: false,
      },
    }),
  );
}

interface FrontendProjectOptions {
  /** The package's own setup file(s) — providers, jsdom polyfills, MSW server. */
  setupFiles?: string[];
}

export function frontendProject({
  setupFiles = [],
}: FrontendProjectOptions = {}) {
  return mergeConfig(
    baseConfig,
    defineConfig({
      plugins: [react()],
      test: {
        name: 'frontend',
        environment: 'jsdom',
        env: { ...staticTestEnv },
        include: [TEST_INCLUDE.frontend],
        setupFiles,
        // Node 25+ ships its own `localStorage` global, `undefined` without
        // `--localstorage-file`, and it shadows jsdom's. Turning it off lets
        // jsdom's through; a no-op on Node 22, where it is already off.
        execArgv: ['--no-experimental-webstorage'],
      },
    }),
  );
}
