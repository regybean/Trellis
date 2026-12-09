import {
  baseConfig,
  containmentOverride,
  restrictEnvAccess,
} from '@acme/eslint-config/base';
import { securityConfig } from '@acme/eslint-config/security';

export default [
  {
    ignores: ['dist/**'],
  },
  ...baseConfig,
  ...securityConfig,
  ...restrictEnvAccess,
  // See docs/adr/0001-mastra-rag-and-memory.md
  ...containmentOverride({ allowMastra: true }),
];
