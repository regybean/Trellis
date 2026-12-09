#!/usr/bin/env node
// @ts-check
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { parseWorkspaceGlobs } from './lib/bank-closure.mjs';
import { repoRoot } from './lib/bank.mjs';

const ROOT = process.argv[2] ? resolve(process.argv[2]) : repoRoot();
const PATHS_FILE = 'bank.paths.json';

if (!existsSync(join(ROOT, PATHS_FILE))) {
  console.log(`check-bank-paths: no ${PATHS_FILE} — this repo is not a bank.`);
  process.exit(0);
}

/** @type {{ bundles: { name: string, paths: string[] }[], exclude: { path: string }[] }} */
const inventory = JSON.parse(readFileSync(join(ROOT, PATHS_FILE), 'utf8'));

const claimed = [
  ...inventory.bundles.flatMap((bundle) =>
    bundle.paths.map((path) => ({ path, source: `bundle "${bundle.name}"` })),
  ),
  ...inventory.exclude.map((entry) => ({
    path: entry.path,
    source: '"exclude"',
  })),
];

const workspaceRoots = new Set(
  parseWorkspaceGlobs(readFileSync(join(ROOT, 'pnpm-workspace.yaml'), 'utf8'))
    .filter((glob) => !glob.startsWith('!'))
    .map((glob) => glob.split('/')[0]),
);

const rootEntries = new Set(
  execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' })
    .split('\0')
    .filter(Boolean)
    .map((path) => path.split('/')[0] ?? path),
);

const unclassified = [...rootEntries]
  .filter((entry) => !workspaceRoots.has(entry))
  .filter(
    (entry) =>
      !claimed.some(
        ({ path }) =>
          path === entry ||
          path.startsWith(`${entry}/`) ||
          entry.startsWith(`${path}/`),
      ),
  )
  .sort();

if (unclassified.length) {
  console.error(
    `\n✖ ${PATHS_FILE} does not classify ${unclassified.length} tracked root-level ${unclassified.length === 1 ? 'entry' : 'entries'}:\n`,
  );
  for (const entry of unclassified) console.error(`  ${entry}`);
  console.error(
    [
      '',
      'Each must be either distributable or deliberately withheld:',
      '  • add it to the `paths` of the bundle it belongs to, or',
      '  • add it to `exclude` with the reason a consumer never takes it.',
      '',
      `Both are edits to ${PATHS_FILE}. There is no third answer, because an`,
      'unclassified root entry is content nobody can take and nobody can see was',
      'left out.',
      '',
    ].join('\n'),
  );
  process.exit(1);
}

console.log(
  `check-bank-paths: all ${rootEntries.size} tracked root-level entries are classified.`,
);
