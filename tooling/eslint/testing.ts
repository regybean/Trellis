import testingLibrary from 'eslint-plugin-testing-library';
import { defineConfig } from 'eslint/config';

export const testingConfig = defineConfig([
  {
    files: ['**/__tests__/**/*.[jt]s?(x)', '**/?(*.)+(spec|test).[jt]s?(x)'],
    plugins: {
      'testing-library': testingLibrary,
    },

    ...testingLibrary.configs['flat/react'],

    rules: {
      'testing-library/no-debugging-utils': 'warn',
      'testing-library/no-wait-for-multiple-assertions': 'error',
      'testing-library/prefer-user-event': 'error',
    },
  },
]);
