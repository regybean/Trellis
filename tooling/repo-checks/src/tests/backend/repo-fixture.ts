import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const packageRoot = path.resolve(import.meta.dirname, '../../..');

export interface RepoFixture {
  readonly globs?: readonly string[];
  readonly files: Readonly<Record<string, string>>;
  readonly tracked?: boolean;
}

const DEFAULT_GLOBS = [
  'apps/*',
  'packages/platform/*',
  'packages/shared/*',
  'packages/features/*',
  'tooling/*',
];

const fixtures: string[] = [];

export function createRepoFixture({
  globs = DEFAULT_GLOBS,
  files,
  tracked = false,
}: RepoFixture): string {
  const root = mkdtempSync(path.join(tmpdir(), 'repo-checks-'));
  fixtures.push(root);

  writeFileSync(
    path.join(root, 'pnpm-workspace.yaml'),
    `packages:\n${globs.map((glob) => `  - ${glob}\n`).join('')}`,
  );

  for (const [rel, contents] of Object.entries(files)) {
    const absolute = path.join(root, rel);
    if (rel.endsWith('/')) {
      mkdirSync(absolute, { recursive: true });
      continue;
    }
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, contents);
  }

  if (tracked) {
    const git = (...args: string[]) =>
      execFileSync('git', args, {
        cwd: root,
        env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' },
      });
    git('init', '-q', '--initial-branch=main');
    git('add', '-A');
  }

  return root;
}

export function removeRepoFixtures(): void {
  for (const root of fixtures.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
}

export interface Run {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly output: string;
}

export function runCheck(bin: string, args: readonly string[]): Run {
  const result = spawnSync(
    'pnpm',
    ['exec', 'tsx', path.join('src', 'bin', `${bin}.ts`), ...args],
    { cwd: packageRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  return {
    status: result.status ?? 1,
    stdout: result.stdout,
    stderr: result.stderr,
    output: result.stdout + result.stderr,
  };
}

export const manifest = (contents: Record<string, unknown>) =>
  `${JSON.stringify(contents, null, 2)}\n`;
