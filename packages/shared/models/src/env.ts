import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod/v4';

import {
  jsonEnv,
  readEnv,
  resolveAppEnv,
  secretsOnly,
  withProfiles,
} from '@acme/env';

import { MODELS_DEVELOPMENT_PROFILE } from './development-profile';
import { chatConfigSchema, embedConfigSchema } from './model-schemas';

const appEnv = resolveAppEnv(process.env.APP_ENV);

export const env = createEnv({
  clientPrefix: 'NEXT_PUBLIC_',
  client: {},
  shared: {
    MODELS_CHAT: jsonEnv(chatConfigSchema),
    MODELS_EMBED: jsonEnv(embedConfigSchema),
  },
  createFinalSchema: (shape) =>
    withProfiles(shape, appEnv, {
      default: MODELS_DEVELOPMENT_PROFILE,
      staging: { MODELS_CHAT: undefined, MODELS_EMBED: undefined },
      production: { MODELS_CHAT: undefined, MODELS_EMBED: undefined },
    }),
  runtimeEnv: {
    MODELS_CHAT: readEnv('MODELS_CHAT'),
    MODELS_EMBED: readEnv('MODELS_EMBED'),
  },
  emptyStringAsUndefined: true,
});

function awsSecretEnv() {
  return createEnv({
    clientPrefix: 'NEXT_PUBLIC_',
    client: {},
    server: {
      AWS_ACCESS_KEY_ID: z.string().nonempty(),
      AWS_SECRET_ACCESS_KEY: z.string().nonempty(),
    },
    createFinalSchema: secretsOnly(appEnv),
    runtimeEnv: {
      AWS_ACCESS_KEY_ID: readEnv('AWS_ACCESS_KEY_ID'),
      AWS_SECRET_ACCESS_KEY: readEnv('AWS_SECRET_ACCESS_KEY'),
    },
    emptyStringAsUndefined: true,
  });
}

function openrouterSecretEnv() {
  return createEnv({
    clientPrefix: 'NEXT_PUBLIC_',
    client: {},
    server: { OPENROUTER_API_KEY: z.string().nonempty() },
    createFinalSchema: secretsOnly(appEnv),
    runtimeEnv: { OPENROUTER_API_KEY: readEnv('OPENROUTER_API_KEY') },
    emptyStringAsUndefined: true,
  });
}

export function validateModelSecrets() {
  if (
    env.MODELS_CHAT.provider === 'bedrock' ||
    env.MODELS_EMBED.provider === 'bedrock'
  ) {
    awsSecretEnv();
  }
  if (env.MODELS_CHAT.provider === 'openrouter') {
    openrouterSecretEnv();
  }
}
