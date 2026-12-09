import { MODELS_DEVELOPMENT_PROFILE } from './development-profile';

interface RoleValues {
  readonly provider: string;
  readonly model: string;
  readonly baseUrl?: string;
}

const { MODELS_CHAT, MODELS_EMBED } = MODELS_DEVELOPMENT_PROFILE;
const roles: readonly RoleValues[] = [MODELS_CHAT, MODELS_EMBED];

const baseUrl = roles.find((role) => role.provider === 'ollama')?.baseUrl;

export const PROVISIONING = {
  ollama: {
    needed: baseUrl !== undefined,
    compose: baseUrl
      ? {
          OLLAMA_PORT: new URL(baseUrl).port,
          OLLAMA_CHAT_MODEL: MODELS_CHAT.model,
          OLLAMA_EMBED_MODEL: MODELS_EMBED.model,
        }
      : {},
  },
};
