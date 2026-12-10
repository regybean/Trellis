import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { repoRoot } from '@acme/workspace-graph';

const root = repoRoot();
const CLI = join(root, 'tooling/test-inventory/src/cli.ts');

const MARKER = 'packages/platform/p-one/global-setup-ran';

let sandbox: string;
let inventory: string;
let byLayer: string;
let byKind: string;
let byKindViaPnpm: string;
let byBoth: string;
let byEveryLayerAndKind: string;
let outStdout: string;
let outFile: string;
let directNames: string[];
let globalSetupRanDirectly: boolean;

function write(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function writePackage(
  dir: string,
  name: string,
  files: Record<string, string>,
) {
  const pkgDir = join(sandbox, dir);
  write(
    join(pkgDir, 'package.json'),
    `${JSON.stringify({ name, version: '0.0.0', private: true }, null, 2)}\n`,
  );
  mkdirSync(join(pkgDir, 'node_modules/@acme'), { recursive: true });
  symlinkSync(
    join(root, 'tooling/test-utils'),
    join(pkgDir, 'node_modules/@acme/test-utils'),
  );
  for (const [path, content] of Object.entries(files)) {
    write(join(pkgDir, path), content);
  }
}

function childEnv() {
  return Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST')),
  );
}

function collect(...args: string[]) {
  return execFileSync(process.execPath, ['--import', 'tsx', CLI, ...args], {
    cwd: sandbox,
    env: childEnv(),
    encoding: 'utf8',
    stdio: 'pipe',
  });
}

function collectFailing(...args: string[]) {
  return spawnSync(process.execPath, ['--import', 'tsx', CLI, ...args], {
    cwd: sandbox,
    env: childEnv(),
    encoding: 'utf8',
  });
}

beforeAll(() => {
  sandbox = mkdtempSync(join(tmpdir(), 'test-inventory-'));

  write(
    join(sandbox, 'package.json'),
    `${JSON.stringify({ name: 'sandbox', private: true }, null, 2)}\n`,
  );
  write(
    join(sandbox, 'pnpm-workspace.yaml'),
    [
      'packages:',
      '  - packages/shared/*',
      '  - packages/platform/*',
      '  - packages/features/*',
      '',
    ].join('\n'),
  );
  execFileSync('git', ['init', '--quiet'], { cwd: sandbox, stdio: 'ignore' });
  symlinkSync(join(root, 'node_modules'), join(sandbox, 'node_modules'));

  writePackage('packages/platform/p-one', '@sandbox/redis', {
    'vitest.config.backend.ts': [
      "import { backendProject } from '@acme/test-utils/vitest';",
      '',
      'export default backendProject({',
      "  webapp: 'sandbox',",
      "  globalSetup: './src/tests/backend/global-setup.ts',",
      '});',
      '',
    ].join('\n'),
    'src/tests/backend/global-setup.ts': [
      "import { writeFileSync } from 'node:fs';",
      '',
      '// Stands in for the real thing: starting testcontainers and pushing a',
      '// schema, then publishing the connection details hydrate-env reads.',
      '// Listing must not reach here.',
      'export default function setup(project) {',
      "  writeFileSync(new URL('../../../global-setup-ran', import.meta.url), 'ran');",
      "  project.provide('infraEnv', {});",
      '}',
      '',
    ].join('\n'),
    'src/tests/backend/unit/keys.test.ts': [
      "describe('nsKey', () => {",
      "  it('namespaces a key', () => {",
      '    expect(1).toBe(1);',
      '  });',
      '',
      "  it.skip('rejects a raw string once the brand lands', () => {",
      '    expect(1).toBe(1);',
      '  });',
      '',
      "  it.each(['read', 'write'])('round-trips a %s', () => {",
      '    expect(1).toBe(1);',
      '  });',
      '});',
      '',
    ].join('\n'),
  });
  writePackage('packages/platform/p-two', '@sandbox/entitlements', {
    'vitest.config.backend.ts': [
      "import { backendProject } from '@acme/test-utils/vitest';",
      '',
      "export default backendProject({ webapp: 'sandbox' });",
      '',
    ].join('\n'),
    'src/tests/backend/integration/service/limits.test.ts': [
      "describe('limits', () => {",
      "  it('spends a credit', () => {",
      '    expect(1).toBe(1);',
      '  });',
      '});',
      '',
    ].join('\n'),
  });
  writePackage('packages/shared/ui', '@sandbox/ui', {
    'vitest.config.frontend.ts': [
      "import { frontendProject } from '@acme/test-utils/vitest';",
      '',
      'export default frontendProject();',
      '',
    ].join('\n'),
    'src/tests/frontend/integration/components/button.test.tsx': [
      "describe('<Button />', () => {",
      "  it('renders its label', () => {",
      '    expect(1).toBe(1);',
      '  });',
      '});',
      '',
    ].join('\n'),
  });
  writePackage('packages/shared/redis', '@other/redis', {});

  writePackage('packages/features/chat', '@sandbox/chat', {
    'vitest.config.backend.ts': [
      "import { backendProject } from '@acme/test-utils/vitest';",
      '',
      "export default backendProject({ webapp: 'sandbox' });",
      '',
    ].join('\n'),
    'vitest.config.frontend.ts': [
      "import { frontendProject } from '@acme/test-utils/vitest';",
      '',
      'export default frontendProject();',
      '',
    ].join('\n'),
    'src/tests/backend/integration/api/send.test.ts': [
      "describe('chat.send', () => {",
      "  it('persists a message', () => {",
      '    expect(1).toBe(1);',
      '  });',
      '});',
      '',
    ].join('\n'),
    'src/tests/frontend/unit/format.test.ts': [
      "describe('formatTimestamp', () => {",
      "  it('renders a relative time', () => {",
      '    expect(1).toBe(1);',
      '  });',
      '});',
      '',
    ].join('\n'),
  });

  const listed = join(sandbox, 'direct.json');
  execFileSync(
    process.execPath,
    [
      join(root, 'node_modules/vitest/vitest.mjs'),
      'list',
      '--config',
      'vitest.config.backend.ts',
      `--json=${listed}`,
    ],
    {
      cwd: join(sandbox, 'packages/platform/p-one'),
      env: childEnv(),
      stdio: 'pipe',
    },
  );
  directNames = (
    JSON.parse(readFileSync(listed, 'utf8')) as { name: string }[]
  ).map((entry) => entry.name);
  globalSetupRanDirectly = existsSync(join(sandbox, MARKER));
  rmSync(join(sandbox, MARKER), { force: true });

  inventory = collect();
  byLayer = collect('--layer', 'backend');
  byKind = collect('--kind', 'unit');
  byKindViaPnpm = collect('--', '--kind', 'unit');
  byBoth = collect('--layer', 'backend', '--kind', 'unit');
  byEveryLayerAndKind = collect(
    '--layer',
    'backend,frontend',
    '--kind',
    'unit,integration',
  );
  const outPath = join(sandbox, 'inventory.md');
  outStdout = collect('--out', outPath);
  outFile = readFileSync(outPath, 'utf8');
}, 300_000);

afterAll(() => {
  rmSync(sandbox, { recursive: true, force: true });
});

function headings(level: number, report = inventory) {
  const prefix = `${'#'.repeat(level)} `;
  return report
    .split('\n')
    .filter((line) => line.startsWith(prefix))
    .map((line) => line.slice(prefix.length));
}

describe('pnpm test:inventory covers every package with tests', () => {
  it('groups packages by layer directory, in dependency order', () => {
    expect(headings(2).map((h) => h.split(' (')[0])).toEqual([
      'platform',
      'shared',
      'features',
    ]);
  });

  it('lists packages alphabetically within a layer, not by directory', () => {
    expect(headings(3).map((h) => h.split(' (')[0])).toEqual([
      '@sandbox/entitlements',
      '@sandbox/redis',
      '@sandbox/ui',
      '@sandbox/chat',
    ]);
  });

  it('gives a package with both sides one heading and a group for each', () => {
    const chat = inventory.slice(inventory.indexOf('### @sandbox/chat'));
    expect(chat).toContain('#### backend/integration/api');
    expect(chat).toContain('#### frontend/unit');
  });

  it('names the group segment as the path under src/tests', () => {
    expect(headings(4).map((h) => h.split(' (')[0])).toContain(
      'frontend/integration/components',
    );
  });
});

describe('pnpm test:inventory counts what it lists', () => {
  it('carries a test count in every heading', () => {
    const counted = [...headings(2), ...headings(3), ...headings(4)];
    expect(counted.length).toBeGreaterThan(0);
    for (const heading of counted) {
      expect(heading).toMatch(/\(\d+ tests?\)$/);
    }
  });

  it('ends on a total that matches the tests it printed', () => {
    const bullets = inventory
      .split('\n')
      .filter((line) => line.startsWith('- ')).length;
    const total = /\*\*Total: (\d+) tests in (\d+) packages\.\*\*/.exec(
      inventory,
    );
    expect(total?.[1]).toBe(String(bullets));
    expect(total?.[2]).toBe('4');
  });

  it('sums each package heading to the total', () => {
    const perPackage = headings(3).map((h) =>
      Number(/\((\d+) tests?\)$/.exec(h)?.[1]),
    );
    const total = Number(/\*\*Total: (\d+) tests/.exec(inventory)?.[1]);
    expect(perPackage.reduce((sum, n) => sum + n, 0)).toBe(total);
  });
});

describe('pnpm test:inventory reports what vitest reports', () => {
  it('lists the same tests vitest list gives for a package directly', () => {
    const redis = inventory.slice(
      inventory.indexOf('### @sandbox/redis'),
      inventory.indexOf('### @sandbox/ui'),
    );
    expect(directNames.length).toBeGreaterThan(0);
    for (const name of directNames) {
      expect(redis).toContain(`- ${name}`);
    }
  });

  it('resolves a computed name into the case it stands for', () => {
    expect(inventory).toContain('- nsKey > round-trips a read');
    expect(inventory).toContain('- nsKey > round-trips a write');
  });

  it('omits a skipped test, which vitest list collects as nothing to run', () => {
    expect(inventory).not.toContain('rejects a raw string');
  });
});

describe('pnpm test:inventory starts no infrastructure', () => {
  it('runs globalSetup when vitest lists the same package directly', () => {
    expect(globalSetupRanDirectly).toBe(true);
  });

  it('leaves globalSetup unrun, so no container and no schema push', () => {
    expect(existsSync(join(sandbox, MARKER))).toBe(false);
  });
});

describe('pnpm test:inventory narrows to the packages named', () => {
  it('lists one package and nothing else when given its full name', () => {
    const only = collect('@sandbox/redis');
    expect(only).toContain('### @sandbox/redis');
    for (const other of [
      '@sandbox/entitlements',
      '@sandbox/ui',
      '@sandbox/chat',
    ]) {
      expect(only).not.toContain(`### ${other}`);
    }
  });

  it('accepts the unscoped tail, as pnpm dev does for an app', () => {
    expect(collect('entitlements')).toBe(collect('@sandbox/entitlements'));
  });

  it('accepts the directory name too', () => {
    expect(collect('p-two')).toBe(collect('@sandbox/entitlements'));
  });

  it('takes several targets at once', () => {
    const both = collect('@sandbox/redis', '@sandbox/ui');
    expect(both).toContain('### @sandbox/redis');
    expect(both).toContain('### @sandbox/ui');
    expect(both).not.toContain('### @sandbox/chat');
  });

  it('counts only what the target contributed', () => {
    const total = /\*\*Total: (\d+) tests in (\d+) packages\.\*\*/.exec(
      collect('@sandbox/redis'),
    );
    expect(total?.[2]).toBe('1');
  });
});

describe('pnpm test:inventory rejects a target it cannot resolve', () => {
  it('exits non-zero naming the token, rather than printing an empty report', () => {
    const run = collectFailing('@sandbox/nope');
    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain('@sandbox/nope');
    expect(run.stdout).toBe('');
  });

  it('refuses to guess when a short name could mean two packages', () => {
    const run = collectFailing('redis');
    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain('@sandbox/redis');
    expect(run.stderr).toContain('@other/redis');
    expect(run.stdout).toBe('');
  });

  it('fails the whole run on one bad token among good ones', () => {
    const run = collectFailing('@sandbox/redis', '@sandbox/nope');
    expect(run.status).not.toBe(0);
    expect(run.stdout).toBe('');
  });
});

describe('pnpm test:inventory narrows to the layers and kinds asked for', () => {
  it('keeps only the layer named, dropping a package that has none of it', () => {
    expect(headings(4, byLayer).every((h) => h.startsWith('backend/'))).toBe(
      true,
    );
    expect(headings(3, byLayer).map((h) => h.split(' (')[0])).toEqual([
      '@sandbox/entitlements',
      '@sandbox/redis',
      '@sandbox/chat',
    ]);
    expect(headings(2, byLayer).map((h) => h.split(' (')[0])).toEqual([
      'platform',
      'features',
    ]);
  });

  it('recounts every heading against the narrowed set', () => {
    const chat = headings(3, byLayer).find((h) =>
      h.startsWith('@sandbox/chat'),
    );
    expect(chat).toBe('@sandbox/chat (1 test)');
    const bullets = byLayer
      .split('\n')
      .filter((l) => l.startsWith('- ')).length;
    expect(byLayer).toContain(`**Total: ${bullets} tests in 3 packages.**`);
  });

  it('keeps only the kind named, across both layers', () => {
    expect(
      headings(4, byKind)
        .map((h) => h.split(' (')[0])
        .sort(),
    ).toEqual(['backend/unit', 'frontend/unit']);
  });

  it('reads the separator pnpm forwards as no argument at all', () => {
    expect(byKindViaPnpm).toBe(byKind);
  });

  it('reads that separator between a target and a flag too', () => {
    expect(collect('@sandbox/chat', '--', '--kind', 'unit')).toBe(
      collect('@sandbox/chat', '--kind', 'unit'),
    );
  });

  it('intersects a target with a filter', () => {
    const chatBackend = collect('@sandbox/chat', '--layer', 'backend');
    expect(headings(3, chatBackend).map((h) => h.split(' (')[0])).toEqual([
      '@sandbox/chat',
    ]);
    expect(headings(4, chatBackend).map((h) => h.split(' (')[0])).toEqual([
      'backend/integration/api',
    ]);
  });

  it('reads a comma-separated list as every name in it', () => {
    expect(byEveryLayerAndKind).toBe(inventory);
  });

  it('composes the two flags as an intersection', () => {
    expect(headings(3, byBoth).map((h) => h.split(' (')[0])).toEqual([
      '@sandbox/redis',
    ]);
    expect(headings(4, byBoth).map((h) => h.split(' (')[0])).toEqual([
      'backend/unit',
    ]);
  });

  it('reports an empty inventory for a name nothing sits under', () => {
    const run = collectFailing('--layer', 'sideways');
    expect(run.status).toBe(0);
    expect(run.stdout).toContain('**Total: 0 tests in 0 packages.**');
  });
});

describe('pnpm test:inventory writes to a file when asked', () => {
  it('puts the report in the file instead of on stdout', () => {
    expect(outStdout).toBe('');
    expect(outFile).toBe(inventory);
  });
});
