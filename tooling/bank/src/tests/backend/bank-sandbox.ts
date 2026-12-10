import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const repoRoot = resolve(here, '../../../../../');

const scriptSources = [
  'tooling/bank/src/bank-sync.mjs',
  'tooling/bank/src/bank-contribute.mjs',
  'tooling/bank/src/setup-wizard.mjs',
  'tooling/bank/src/lib/bank.mjs',
  'tooling/bank/src/lib/bank-closure.mjs',
];

export const gitEnv = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_AUTHOR_NAME: 'Bank Test',
  GIT_AUTHOR_EMAIL: 'bank@test.invalid',
  GIT_COMMITTER_NAME: 'Bank Test',
  GIT_COMMITTER_EMAIL: 'bank@test.invalid',
};

const sandboxes: string[] = [];

export function cleanupSandboxes() {
  for (const dir of sandboxes.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function git(cwd: string, args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    env: gitEnv,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
}

export function write(repo: string, path: string, content: string) {
  const file = join(repo, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

export function commit(repo: string, message: string) {
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', message]);
}

export function read(repo: string, path: string) {
  return readFileSync(join(repo, path), 'utf8');
}

export function writeJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

export function treePaths(repo: string, ref: string) {
  return git(repo, ['ls-tree', '-r', '--name-only', ref]).split('\n').sort();
}

export function numberedLines(first: string, last: string) {
  return [
    first,
    ...Array.from({ length: 10 }, (_, i) => `line ${i + 2}`),
    last,
  ].join('\n');
}

export interface Sandbox {
  bank: string;
  consumer: string;
}

export interface SetupOptions {
  packages?: string[];
  bundles?: string[];
  omit?: string[];
  contributable?: string[];
  manifest?: boolean;
}

export function writePackage(
  bank: string,
  path: string,
  pkg: Record<string, unknown>,
  source = 'export const value = true;\n',
) {
  write(bank, `${path}/package.json`, `${JSON.stringify(pkg, null, 2)}\n`);
  write(bank, `${path}/index.js`, source);
}

export function setup({
  packages = ['@acme/eslint-config', '@acme/prettier-config'],
  bundles = [],
  omit = [],
  contributable = [],
  manifest = true,
}: SetupOptions = {}): Sandbox {
  const root = mkdtempSync(join(tmpdir(), 'bank-sandbox-'));
  sandboxes.push(root);
  const bank = join(root, 'bank');
  const consumer = join(root, 'consumer');

  mkdirSync(bank);
  git(bank, ['init', '-q', '-b', 'main']);
  write(
    bank,
    'pnpm-workspace.yaml',
    ['packages:', '  - apps/*', '  - packages/*', '  - tooling/*', ''].join(
      '\n',
    ),
  );
  write(
    bank,
    'bank.paths.json',
    `${JSON.stringify(
      {
        version: 1,
        bundles: [
          {
            name: 'root',
            description: 'The workspace itself.',
            alwaysIncluded: true,
            paths: ['turbo.json', 'pnpm-workspace.yaml'],
          },
          {
            name: 'docs',
            description: 'The guide. Everything a reader needs.',
            paths: ['docs'],
          },
          { name: 'agents', paths: ['.claude/settings.json'] },
          {
            name: 'infra',
            description: 'The local dev stack.',
            paths: ['deploy'],
          },
        ],
        exclude: [
          { path: 'apps', reason: "An app is the consumer's own." },
          {
            path: 'bank.paths.json',
            reason: 'Read at the bank ref, never off the consumer’s disk.',
          },
        ],
      },
      null,
      2,
    )}\n`,
  );
  write(bank, 'turbo.json', '{ "tasks": {} }\n');
  write(bank, 'docs/guide.md', '# bank\n');
  write(bank, '.claude/settings.json', '{ "permissions": {} }\n');
  write(bank, '.claude/skills/generated.md', '# regenerated on postinstall\n');
  write(bank, 'deploy/compose.yaml', 'services: {}\n');
  writePackage(
    bank,
    'tooling/eslint',
    { name: '@acme/eslint-config', version: '0.0.0' },
    numberedLines('bank first', 'bank last'),
  );
  writePackage(
    bank,
    'tooling/prettier',
    { name: '@acme/prettier-config', version: '0.0.0' },
    'export default {};\n',
  );
  writePackage(bank, 'packages/logger', {
    name: '@acme/logger',
    version: '0.0.0',
    devDependencies: { '@acme/eslint-config': 'workspace:*' },
  });
  writePackage(bank, 'packages/db', {
    name: '@acme/db',
    version: '0.0.0',
    dependencies: { '@acme/logger': 'workspace:*', postgres: 'catalog:' },
    acme: { infra: ['postgres'] },
  });
  writePackage(bank, 'apps/web', {
    name: '@acme/web',
    version: '0.0.0',
    dependencies: { '@acme/db': 'workspace:*' },
  });
  commit(bank, 'bank: initial');

  mkdirSync(consumer);
  git(consumer, ['init', '-q', '-b', 'main']);
  for (const source of scriptSources) {
    const target = join(consumer, source);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(repoRoot, source), target);
  }
  if (manifest) {
    write(
      consumer,
      'bank.manifest.json',
      `${JSON.stringify(
        { upstream: bank, ref: 'main', packages, bundles, omit, contributable },
        null,
        2,
      )}\n`,
    );
  }
  write(consumer, 'apps/consumer/own.ts', 'export const mine = true;\n');
  commit(consumer, 'consumer: initial');

  return { bank, consumer };
}

export function editManifest(
  consumer: string,
  patch: Record<string, unknown>,
  message = 'consumer: edit manifest',
) {
  const manifest: unknown = JSON.parse(read(consumer, 'bank.manifest.json'));
  write(
    consumer,
    'bank.manifest.json',
    `${JSON.stringify({ ...(manifest as object), ...patch }, null, 2)}\n`,
  );
  commit(consumer, message);
}

export interface Run {
  status: number;
  stdout: string;
  stderr: string;
}

export function runScript(
  consumer: string,
  script: string,
  args: string[] = [],
  input = '',
): Run {
  const result = spawnSync('node', [script, ...args], {
    cwd: consumer,
    env: gitEnv,
    encoding: 'utf8',
    input,
  });
  if (result.error) throw result.error;
  return {
    status: result.status ?? -1,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

export function derive<T>(
  { bank, consumer }: Sandbox,
  ref: string,
  expression: string,
): T {
  const run = runScript(consumer, '--input-type=module', [
    '-e',
    [
      "import { fetchBank } from './tooling/bank/src/lib/bank.mjs';",
      "import { bankOffer, closurePreview } from './tooling/bank/src/lib/bank-closure.mjs';",
      `const sha = fetchBank(${JSON.stringify(bank)}, ${JSON.stringify(ref)});`,
      'const offer = bankOffer(sha);',
      `console.log(JSON.stringify(${expression}));`,
    ].join('\n'),
  ]);
  if (run.status !== 0)
    throw new Error(`expected the derivation to succeed: ${run.stderr}`);
  return JSON.parse(run.stdout) as T;
}

export function sync(consumer: string) {
  const run = runScript(consumer, 'tooling/bank/src/bank-sync.mjs');
  if (run.status !== 0)
    throw new Error(`expected bank:sync to succeed: ${run.stderr}`);
  return run.stdout;
}

export function merge(consumer: string, extra: string[] = []) {
  return git(consumer, ['merge', '--no-edit', ...extra, 'vendor/bank']);
}

export function syncAndMerge(consumer: string) {
  sync(consumer);
  merge(consumer, ['--allow-unrelated-histories']);
}
