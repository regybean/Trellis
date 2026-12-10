import { postgresContainer } from '@acme/db/testing';
import { runInfraSetup } from '@acme/test-utils/setup';

export default runInfraSetup([postgresContainer]);
