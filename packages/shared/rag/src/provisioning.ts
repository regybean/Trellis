import { RAG_DEVELOPMENT_PROFILE } from './development-profile';

export const PROVISIONING = {
  postgres: {
    compose: { DB_VECTOR_NAME: RAG_DEVELOPMENT_PROFILE.DB_VECTOR_NAME },
  },
};
