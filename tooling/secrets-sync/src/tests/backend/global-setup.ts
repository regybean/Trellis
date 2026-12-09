import type { InfraDescriptor } from '@acme/test-utils/infra';
import { runInfraSetup } from '@acme/test-utils/setup';

const localstackContainer: InfraDescriptor = {
  name: 'localstack',
  // Pin to a community image — `:latest` can resolve to a license-gated build.
  image: 'localstack/localstack:3.8.1',
  containerPort: 4566,
  containerEnv: { SERVICES: 's3,secretsmanager' },
  wait: { kind: 'log', pattern: 'Ready.' },
  provides: (host, port) => ({ AWS_ENDPOINT_URL: `http://${host}:${port}` }),
};

export default runInfraSetup([localstackContainer]);
