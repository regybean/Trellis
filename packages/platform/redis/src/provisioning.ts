import { REDIS_DEVELOPMENT_PROFILE } from './development-profile';

export const PROVISIONING = {
  redis: {
    compose: {
      REDIS_PORT: new URL(REDIS_DEVELOPMENT_PROFILE.REDIS_URL).port,
    },
  },
};
