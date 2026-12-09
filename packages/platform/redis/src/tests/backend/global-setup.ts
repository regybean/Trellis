import { runInfraSetup } from '@acme/test-utils/setup';

import { redisContainer } from '../../testing';

export default runInfraSetup([redisContainer]);
