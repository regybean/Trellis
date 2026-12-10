import { baseConfig } from '@acme/eslint-config/base';
import { securityConfig } from '@acme/eslint-config/security';

export default [
  {
    ignores: ['dist/**'],
  },
  ...baseConfig,
  ...securityConfig,
  {
    files: ['src/**/*.ts'],
    rules: {
      'no-restricted-syntax': 'off',
    },
  },
];
