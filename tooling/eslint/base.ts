import * as path from 'node:path';
import type { Linter } from 'eslint';
import { includeIgnoreFile } from '@eslint/compat';
import eslint from '@eslint/js';
import importPlugin from 'eslint-plugin-import';
import turboPlugin from 'eslint-plugin-turbo';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

const banMastra = {
  group: ['@mastra/*'],
  message:
    'Mastra imports are contained to @acme/rag and @acme/chat. Consume them through those packages.',
};
const banBetterAuth = {
  group: ['better-auth', 'better-auth/*'],
  allowTypeImports: true,
  message:
    'better-auth imports belong in apps or @acme/auth. Read the principal off the tRPC context, or the client status off @acme/hooks.',
};
const banFeatureTrpc = {
  group: ['**/trpc/react', '**/trpc/server', '@trpc/*'],
  message:
    'Feature components must not call tRPC directly — put data access in src/hooks/ (see AGENTS.md → Slice contract enforcement).',
};

export const banConsole = {
  selector: "CallExpression[callee.object.name='console']",
  message:
    "Direct console usage is not allowed. Use `import { logger } from '@acme/logger'` instead for structured logging.",
};
const banFrontendSeamMocks = [
  {
    selector:
      "CallExpression[callee.object.name='vi'][callee.property.name='mock'] > Literal[value=/trpc\\u002Freact$/]",
    message:
      'Frontend tests mock the network at the HTTP boundary (MSW), not the tRPC client you own. Use trpcMsw + setupServer from your feature setup.',
  },
  {
    selector:
      "CallExpression[callee.object.name='vi'][callee.property.name='mock'] > Literal[value=/^\\.\\.?\\u002F.*hooks/]",
    message:
      "Frontend tests must not mock a feature's own hook — the hook is the contract under test. Drive it through MSW and assert the observable outcome.",
  },
  {
    selector:
      "CallExpression[callee.object.name='vi'][callee.property.name='mock'] > Literal[value=/^react-toastify$/]",
    message:
      'Assert toasts via a real <ToastContainer /> in the DOM, not a mocked react-toastify. Toast output is user-visible, not a true external.',
  },
];

const seamImplementationNames = [
  'createSubscriptionsEntitlements',
  'unlimitedEntitlements',
];

const banSeamConstruction = (compositionRoot: string): ImportPattern => ({
  group: ['@acme/subscriptions', '@acme/entitlements'],
  importNames: seamImplementationNames,
  message: `Seam implementations are constructed in one file per app — this app's is ${compositionRoot}. Import the built value from there instead of constructing a second one.`,
});

type ImportPattern = {
  group: string[];
  message: string;
  allowTypeImports?: boolean;
  importNames?: string[];
};

const banImports = (patterns: ImportPattern[]): Linter.RuleEntry => [
  'error',
  { patterns },
];

const defaultContainment = defineConfig(
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': banImports([banMastra, banBetterAuth]),
    },
  },
  {
    files: ['src/components/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': banImports([
        banFeatureTrpc,
        banMastra,
        banBetterAuth,
      ]),
    },
  },
);

/**
 * Per-package exception to the containment default. Spread this at the *end* of
 * a package's eslint.config (after `restrictEnvAccess`) so it wins. Pass
 * `allowMastra`/`allowBetterAuth` for the blessed vendor homes; `feature: true`
 * re-asserts the component tRPC ban when a feature also relaxes a vendor.
 *
 * `compositionRoot` is an app's package-relative composition root — the one file
 * allowed to construct a seam implementation (see `banSeamConstruction`). Each
 * app names its own, so the four are free to differ.
 */
export function containmentOverride({
  allowMastra = false,
  allowBetterAuth = false,
  feature = false,
  compositionRoot,
}: {
  allowMastra?: boolean;
  allowBetterAuth?: boolean;
  feature?: boolean;
  compositionRoot?: string;
} = {}) {
  const patterns: ImportPattern[] = [
    ...(allowMastra ? [] : [banMastra]),
    ...(allowBetterAuth ? [] : [banBetterAuth]),
  ];
  return defineConfig(
    {
      files: ['**/*.{ts,tsx}'],
      rules: { 'no-restricted-imports': banImports(patterns) },
    },
    ...(feature
      ? [
          {
            files: ['src/components/**/*.{ts,tsx}'],
            rules: {
              'no-restricted-imports': banImports([
                banFeatureTrpc,
                ...patterns,
              ]),
            },
          },
        ]
      : []),
    // Last, and re-declaring `patterns`, because flat config *replaces* rule
    // options rather than merging them — whichever block matches a file last
    // supplies the whole option set.
    ...(compositionRoot
      ? [
          {
            files: ['**/*.{ts,tsx}'],
            ignores: [compositionRoot],
            rules: {
              'no-restricted-imports': banImports([
                ...patterns,
                banSeamConstruction(compositionRoot),
              ]),
            },
          },
        ]
      : []),
  );
}

/**
 * All packages that leverage t3-env should use this rule
 */
export const restrictEnvAccess = defineConfig(
  {
    ignores: ['**/env.ts', '**/env-providers.ts'],
  },
  {
    files: ['**/*.js', '**/*.ts', '**/*.tsx'],
    rules: {
      'no-restricted-properties': [
        'error',
        {
          object: 'process',
          property: 'env',
          message:
            "Use `import { env } from '~/env'` instead to ensure validated types.",
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          name: 'process',
          importNames: ['env'],
          message:
            "Use `import { env } from '~/env'` instead to ensure validated types.",
        },
      ],
    },
  },
  ...defaultContainment,
  {
    files: ['**/tests/**/*.{js,ts,tsx}', '**/*.test.{js,ts,tsx}'],
    rules: {
      'no-restricted-properties': 'off',
    },
  },
);

export const baseConfig = defineConfig(
  includeIgnoreFile(path.join(import.meta.dirname, '../../.gitignore')),
  { ignores: ['**/*.config.*'] },
  {
    files: ['**/*.js', '**/*.ts', '**/*.tsx'],
    plugins: {
      import: importPlugin,
      turbo: turboPlugin,
    },
    extends: [
      eslint.configs.recommended,
      ...tseslint.configs.recommended,
      ...tseslint.configs.recommendedTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
    ],
    rules: {
      ...turboPlugin.configs.recommended.rules,
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'warn',
        { prefer: 'type-imports', fixStyle: 'separate-type-imports' },
      ],
      '@typescript-eslint/no-misused-promises': [
        2,
        { checksVoidReturn: { attributes: false } },
      ],
      '@typescript-eslint/no-unnecessary-condition': [
        'error',
        {
          allowConstantLoopConditions: true,
        },
      ],
      '@typescript-eslint/no-non-null-assertion': 'error',
      'import/consistent-type-specifier-style': ['error', 'prefer-top-level'],
      'no-restricted-syntax': ['error', banConsole],
    },
  },
  {
    linterOptions: { reportUnusedDisableDirectives: true },
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['**/tests/frontend/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error', banConsole, ...banFrontendSeamMocks],
    },
  },
  ...defaultContainment,
);
