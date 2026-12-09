import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../../../../../');
const CHECKER = join(repoRoot, 'tooling/bank/src/check-bank-paths.mjs');

const CHECKER_FILES = [
  'check-bank-paths.mjs',
  'lib/bank.mjs',
  'lib/bank-closure.mjs',
];

const sandboxes: string[] = [];

afterEach(() => {
  for (const dir of sandboxes.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

const inventory = (
  bundles: { name: string; paths: string[] }[],
  exclude: string[],
) =>
  `${JSON.stringify(
    {
      version: 1,
      bundles: bundles.map((bundle) => ({ ...bundle, alwaysIncluded: true })),
      exclude: exclude.map((path) => ({
        path,
        reason: 'A consumer never takes it.',
      })),
    },
    null,
    2,
  )}\n`;

function baseline(): Record<string, string> {
  return {
    'pnpm-workspace.yaml': 'packages:\n  - packages/*\n',
    'bank.paths.json': inventory(
      [{ name: 'root', paths: ['package.json', 'pnpm-workspace.yaml'] }],
      ['README.md', 'bank.paths.json'],
    ),
    'package.json': '{ "name": "fixture" }\n',
    'README.md': '# fixture\n',
    'packages/alpha/package.json': '{ "name": "@fixture/alpha" }\n',
  };
}

function sandbox(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'check-bank-paths-'));
  sandboxes.push(dir);

  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }

  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd: dir,
      env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' },
    });
  git('init', '-q', '--initial-branch=main');
  git('add', '-A');

  return dir;
}

function relocate(dir: string, at: string) {
  for (const file of CHECKER_FILES) {
    const target = join(dir, at, file);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(repoRoot, 'tooling/bank/src', file), target);
  }
  return join(at, 'check-bank-paths.mjs');
}

function run(script: string, args: string[] = [], cwd = repoRoot) {
  const result = spawnSync('node', [script, ...args], {
    cwd,
    encoding: 'utf8',
  });
  if (result.error) throw result.error;
  return {
    status: result.status,
    output: result.stdout + result.stderr,
  };
}

describe('check-bank-paths enforces the inventory', () => {
  it('passes a repo whose every root entry is classified', () => {
    const dir = sandbox(baseline());

    const { status, output } = run(CHECKER, [dir]);

    expect(status).toBe(0);
    expect(output).toContain('all 5 tracked root-level entries are classified');
  });

  it('fails naming a tracked root entry in no bundle and no exclusion', () => {
    const dir = sandbox({ ...baseline(), 'CHANGELOG.md': '# changes\n' });

    const { status, output } = run(CHECKER, [dir]);

    expect(status).toBe(1);
    expect(output).toContain('CHANGELOG.md');
    expect(output).toContain('does not classify 1 tracked root-level entry');
  });

  it('accepts a bundle path nested inside the root entry it classifies', () => {
    const dir = sandbox({
      ...baseline(),
      'bank.paths.json': inventory(
        [
          { name: 'root', paths: ['package.json', 'pnpm-workspace.yaml'] },
          { name: 'scaffolding', paths: ['turbo/generators'] },
        ],
        ['README.md', 'bank.paths.json'],
      ),
      'turbo/generators/config.ts': 'export default {};\n',
    });

    const { status } = run(CHECKER, [dir]);

    expect(status).toBe(0);
  });
});

describe('check-bank-paths finds the repo root', () => {
  it('enforces the inventory from a depth other than the one it ships at', () => {
    const dir = sandbox({ ...baseline(), 'CHANGELOG.md': '# changes\n' });
    const relocated = relocate(dir, 'tooling/bank/src');

    const { status, output } = run(relocated, [], dir);

    expect(status).toBe(1);
    expect(output).toContain('CHANGELOG.md');
  });

  it('finds it from a subdirectory too, not just from the root', () => {
    const dir = sandbox({ ...baseline(), 'CHANGELOG.md': '# changes\n' });
    const relocated = relocate(dir, 'tooling/bank/src');

    const { status, output } = run(
      join(dir, relocated),
      [],
      join(dir, 'packages/alpha'),
    );

    expect(status).toBe(1);
    expect(output).toContain('CHANGELOG.md');
  });

  it('no-ops and exits 0 in a consumer repo, which has no inventory', () => {
    const consumer = baseline();
    delete consumer['bank.paths.json'];
    const dir = sandbox(consumer);
    const relocated = relocate(dir, 'tooling/bank/src');

    const { status, output } = run(relocated, [], dir);

    expect(status).toBe(0);
    expect(output).toContain('this repo is not a bank');
  });
});
