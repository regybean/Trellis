import {
  banConsole,
  baseConfig,
  containmentOverride,
  restrictEnvAccess,
} from '@acme/eslint-config/base';
import { reactConfig } from '@acme/eslint-config/react';
import { securityConfig } from '@acme/eslint-config/security';
import { testingConfig } from '@acme/eslint-config/testing';

const STREAM_CALL_SITE = 'src/api/services/chat-turn-stream.ts';

const banAgentStream = {
  selector:
    "CallExpression[callee.object.name='chatAgent'][callee.property.name='stream']",
  message: `chatAgent.stream has exactly one call site: ${STREAM_CALL_SITE}. Retrieval is fail-open without a scoped request context, so stream a Turn through streamScopedTurn instead.`,
};

// `no-restricted-syntax` takes an option ARRAY, and flat config replaces rule
// options rather than merging them — so every block below that sets this rule
// has to re-carry the shared `banConsole` (imported from the base config, not
// restated) or it silently drops out of force.

export default [
  {
    ignores: ['.next/**'],
  },
  ...baseConfig,
  ...reactConfig,
  ...securityConfig,
  ...restrictEnvAccess,
  ...testingConfig,
  ...containmentOverride({ allowMastra: true, feature: true }),
  {
    files: ['src/**/*.ts', 'src/**/*.tsx'],
    ignores: ['src/tests/frontend/**'],
    rules: {
      'no-restricted-syntax': ['error', banConsole, banAgentStream],
    },
  },
  {
    files: [STREAM_CALL_SITE],
    rules: {
      'no-restricted-syntax': ['error', banConsole],
    },
  },
];
