import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  cleanupSandboxes,
  commit,
  git,
  numberedLines,
  repoRoot,
  runScript,
  setup,
  syncAndMerge,
  write,
} from './bank-sandbox';
import { readJson, stringMap } from './json';

afterEach(cleanupSandboxes);

const hasGitleaks =
  spawnSync('gitleaks', ['version'], { stdio: 'ignore' }).status === 0;

function contribute(consumer: string, args: string[], input = '') {
  return runScript(
    consumer,
    'tooling/bank/src/bank-contribute.mjs',
    args,
    input,
  );
}

function branches(bank: string) {
  return git(bank, ['for-each-ref', '--format=%(refname:short)', 'refs/heads/'])
    .split('\n')
    .filter(Boolean)
    .sort();
}

function divergeLocally(consumer: string, last = 'consumer fixed the tail') {
  write(consumer, 'tooling/eslint/index.js', numberedLines('bank first', last));
  commit(consumer, 'consumer: fix the tail');
}

describe('bank:contribute refuses before anything leaves the repo', () => {
  it('refuses every path while contributable is empty, and says a human must add it', () => {
    const { bank, consumer } = setup();
    syncAndMerge(consumer);
    divergeLocally(consumer);

    const { status, stderr } = contribute(consumer, [
      'tooling/eslint/index.js',
    ]);

    expect(status).toBe(1);
    expect(stderr).toContain('"contributable"');
    expect(stderr).toContain('is empty');
    expect(stderr).toContain('Add the path');
    expect(stderr).toContain('Layer is not the test');
    expect(branches(bank)).toEqual(['main']);
  });

  it('refuses a path outside the allowlist, naming it and what is allowed', () => {
    const { bank, consumer } = setup({ contributable: ['tooling'] });
    syncAndMerge(consumer);
    write(consumer, 'turbo.json', '{ "tasks": { "lint": {} } }\n');
    commit(consumer, 'consumer: add a lint task');

    const { status, stderr } = contribute(consumer, ['turbo.json']);

    expect(status).toBe(1);
    expect(stderr).toContain('not in the "contributable" allowlist');
    expect(stderr).toContain('turbo.json');
    expect(stderr).toContain('Allowed today: tooling');
    expect(branches(bank)).toEqual(['main']);
  });

  it('refuses uncommitted changes rather than publishing the working tree', () => {
    const { bank, consumer } = setup({ contributable: ['tooling'] });
    syncAndMerge(consumer);
    write(
      consumer,
      'tooling/eslint/index.js',
      numberedLines('bank first', 'unsaved'),
    );

    const { status, stderr } = contribute(consumer, [
      'tooling/eslint/index.js',
    ]);

    expect(status).toBe(1);
    expect(stderr).toContain('uncommitted changes');
    expect(branches(bank)).toEqual(['main']);
  });

  it('refuses when the repo has never synced, so there is no base to diff against', () => {
    const { bank, consumer } = setup({ contributable: ['tooling'] });

    const { status, stderr } = contribute(consumer, [
      'tooling/eslint/index.js',
    ]);

    expect(status).toBe(1);
    expect(stderr).toContain('vendor/bank does not exist');
    expect(branches(bank)).toEqual(['main']);
  });

  it('rejects an option rather than treating it as a path', () => {
    const { consumer } = setup({ contributable: ['tooling'] });

    const { status, stderr } = contribute(consumer, ['--yes', 'tooling']);

    expect(status).toBe(1);
    expect(stderr).toContain('unknown option --yes');
    expect(stderr).toContain('There is no flag to skip the confirmation');
  });
});

describe('bank:contribute with nothing to send', () => {
  it('says there is nothing to contribute and exits 0', () => {
    const { bank, consumer } = setup({ contributable: ['tooling'] });
    syncAndMerge(consumer);

    const { status, stdout } = contribute(consumer, ['tooling/eslint']);

    expect(status).toBe(0);
    expect(stdout).toContain('Nothing to contribute');
    expect(branches(bank)).toEqual(['main']);
  });
});

describe('bank:contribute opens the PR only after a human confirms', () => {
  it.skipIf(!hasGitleaks)(
    'prints the whole diff and aborts when the confirmation is not typed',
    () => {
      const { bank, consumer } = setup({ contributable: ['tooling'] });
      syncAndMerge(consumer);
      divergeLocally(consumer);

      const { status, stdout, stderr } = contribute(
        consumer,
        ['tooling/eslint/index.js'],
        'no\n',
      );

      expect(stdout).toContain('--- a/tooling/eslint/index.js');
      expect(stdout).toContain('+consumer fixed the tail');
      expect(stdout).toContain('-bank last');
      expect(stdout).toContain('Type "contribute" to open the PR');

      expect(status).toBe(1);
      expect(stderr).toContain('aborted');
      expect(branches(bank)).toEqual(['main']);
    },
  );

  it.skipIf(!hasGitleaks)(
    'pushes a branch based on the bank commit this consumer merged',
    () => {
      const { bank, consumer } = setup({ contributable: ['tooling'] });
      syncAndMerge(consumer);
      divergeLocally(consumer);
      const bankTip = git(bank, ['rev-parse', 'main']);

      const { status, stdout } = contribute(
        consumer,
        ['tooling/eslint/index.js'],
        'contribute\n',
      );

      expect(status).toBe(0);
      const contributed = branches(bank).filter((name) => name !== 'main');
      expect(contributed).toHaveLength(1);
      const [pushed = ''] = contributed;
      expect(pushed).toContain('contribute/');
      expect(stdout).toContain(`Pushed ${pushed}`);

      expect(git(bank, ['rev-parse', `${pushed}^`])).toBe(bankTip);
      expect(
        git(bank, ['show', `${pushed}:tooling/eslint/index.js`]),
      ).toContain('consumer fixed the tail');
      expect(git(bank, ['diff', '--name-only', bankTip, pushed])).toBe(
        'tooling/eslint/index.js',
      );
    },
  );

  it.skipIf(!hasGitleaks)(
    'aborts and opens nothing when gitleaks flags the diff',
    () => {
      const { bank, consumer } = setup({ contributable: ['tooling'] });
      syncAndMerge(consumer);
      const key = `AKIA${'ZZ4RVLXNQ2X7YAB6'}`;
      write(
        consumer,
        'tooling/eslint/index.js',
        numberedLines('bank first', `export const accessKeyId = "${key}";`),
      );
      commit(consumer, 'consumer: wire up the uploader');

      const { status, stderr } = contribute(
        consumer,
        ['tooling/eslint/index.js'],
        'contribute\n',
      );

      expect(status).toBe(1);
      expect(stderr).toContain('gitleaks flagged the diff');
      expect(branches(bank)).toEqual(['main']);
    },
  );
});

describe('nothing invokes bank:contribute automatically', () => {
  function walk(dir: string): string[] {
    if (!existsSync(join(repoRoot, dir))) return [];

    return readdirSync(join(repoRoot, dir), { withFileTypes: true }).flatMap(
      (entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return walk(path);
        return entry.isFile() ? [path] : [];
      },
    );
  }

  const invocation =
    /(?:node|pnpm|npm|yarn|bun)\s+(?:(?:run|exec)\s+|(?:--filter|-C)\s+\S+\s+)?[^\s'"]*bank[:-]contribute/;

  it('is invoked by no workflow, hook or other script in this repo', () => {
    const automation = [
      ...walk('.github'),
      'lefthook.yml',
      ...walk('scripts'),
      ...walk('tooling/bank/src').filter((path) => {
        const inPackage = relative('tooling/bank/src', path);
        return (
          inPackage !== 'bank-contribute.mjs' && !inPackage.startsWith('tests/')
        );
      }),
    ];

    const invoking = automation.filter((path) =>
      invocation.test(readFileSync(join(repoRoot, path), 'utf8')),
    );

    expect(invoking).toEqual([]);
  });

  it('is defined as exactly one script per manifest and used by no other', () => {
    const referencing = (manifest: string) => {
      const scripts = stringMap(readJson(join(repoRoot, manifest)), 'scripts');

      return Object.entries(scripts)
        .filter(([, command]) => invocation.test(command))
        .map(([name]) => name);
    };

    expect(referencing('package.json')).toEqual(['bank:contribute']);
    expect(referencing('tooling/bank/package.json')).toEqual([
      'bank:contribute',
    ]);
  });
});
