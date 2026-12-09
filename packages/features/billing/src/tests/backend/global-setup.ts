import { postgresContainer } from '@acme/db/testing';
import { redisContainer } from '@acme/redis/testing';
import { runInfraSetup } from '@acme/test-utils/setup';

import { localstripeContainer } from '../../testing';

export default runInfraSetup([
  postgresContainer,
  redisContainer,
  localstripeContainer,
]);
