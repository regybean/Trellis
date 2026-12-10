import { DB_DEVELOPMENT_PROFILE } from './development-profile';

export const PROVISIONING = {
  postgres: {
    compose: {
      DB_PORT: DB_DEVELOPMENT_PROFILE.DB_PORT,
      DB_USER: DB_DEVELOPMENT_PROFILE.DB_USER,
      DB_NAME: DB_DEVELOPMENT_PROFILE.DB_NAME,
    },
  },
};
