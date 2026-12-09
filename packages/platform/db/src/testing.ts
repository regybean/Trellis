import type { InfraDescriptor } from '@acme/test-utils/infra';

import { DB_DEVELOPMENT_PROFILE } from './development-profile';

const { DB_USER: TEST_USER, DB_NAME: TEST_DB } = DB_DEVELOPMENT_PROFILE;
const TEST_SECRET = 'password123';
const TEST_VECTOR_DB = 'vectordb';

export const postgresContainer: InfraDescriptor = {
  name: 'postgres',
  image: 'pgvector/pgvector:pg17',
  containerPort: 5432,
  containerEnv: {
    POSTGRES_USER: TEST_USER,
    POSTGRES_PASSWORD: TEST_SECRET,
    POSTGRES_DB: TEST_DB,
    DB_VECTOR_NAME: TEST_VECTOR_DB,
  },
  // The pgvector image logs this once during init and again when finally ready.
  wait: {
    kind: 'log',
    pattern: 'database system is ready to accept connections',
    times: 2,
  },
  bindMounts: [
    {
      repoPath: 'deploy/ops/db-init',
      target: '/docker-entrypoint-initdb.d',
      mode: 'ro',
    },
  ],
  provides: (host, port) => ({
    DB_HOST: host,
    DB_PORT: String(port),
    DB_USER: TEST_USER,
    DB_PASSWORD: TEST_SECRET,
    DB_NAME: TEST_DB,
  }),
};
