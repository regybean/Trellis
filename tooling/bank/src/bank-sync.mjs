#!/usr/bin/env node
// @ts-check
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describeUnmatched, resolveInclude } from './lib/bank-closure.mjs';
import {
  at,
  BankError,
  defaultBranch,
  enterRepoRoot,
  fail,
  fetchBank,
  git,
  gitOrNull,
  MANIFEST,
  readManifest,
  under,
  VENDOR_BRANCH,
  VENDOR_REF,
  vendorCommitMessage,
} from './lib/bank.mjs';

const EXIT_UP_TO_DATE = 0;
const EXIT_ERROR = 1;
const EXIT_BEHIND = 2;

/**
 * @param {string} root
 * @param {string} sha
 * @param {string[]} include
 * @returns {string}
 */
function buildFilteredTree(root, sha, include) {
  const entries = git(['ls-tree', '-r', '-z', sha], {
    cwd: root,
    maxBuffer: 256 * 1024 * 1024,
  })
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const record = line.split('\t');
      const meta = at(record, 0, 'ls-tree entry').split(' ');
      return {
        mode: at(meta, 0, 'ls-tree mode'),
        object: at(meta, 2, 'ls-tree object'),
        path: at(record, 1, 'ls-tree path'),
      };
    })
    .filter((entry) => include.some((prefix) => under(entry.path, prefix)));

  if (entries.length === 0)
    return fail(
      `nothing at ${sha.slice(0, 8)} matches "include" — the vendor branch would be empty`,
    );

  const indexDir = mkdtempSync(join(tmpdir(), 'bank-sync-'));
  try {
    const env = { ...process.env, GIT_INDEX_FILE: join(indexDir, 'index') };
    git(['update-index', '--index-info'], {
      cwd: root,
      env,
      input: entries
        .map((entry) => `${entry.mode} ${entry.object}\t${entry.path}`)
        .join('\n'),
    });
    return git(['write-tree'], { cwd: root, env });
  } finally {
    rmSync(indexDir, { recursive: true, force: true });
  }
}

/**
 * @param {string[]} args
 * @param {string[]} include
 * @returns {string[]}
 */
function diffFields(args, include) {
  return git(['diff', '-z', ...args, '--', ...include], {
    maxBuffer: 64 * 1024 * 1024,
  })
    .split('\0')
    .filter(Boolean);
}

/**
 * @param {string[]} files
 * @param {string[]} include
 * @returns {{ prefix: string, files: number }[]}
 */
function byIncludePath(files, include) {
  return include
    .map((prefix) => ({
      prefix,
      files: files.filter((file) => under(file, prefix)).length,
    }))
    .filter((entry) => entry.files > 0);
}

/**
 * @param {string} vendor
 * @param {string[]} include
 * @returns {{ merged: false } | { merged: true, entries: { status: string, path: string }[] }}
 */
function localModifications(vendor, include) {
  const base = gitOrNull(['merge-base', 'HEAD', vendor]);
  if (!base) return { merged: false };

  const fields = diffFields(['--name-status', base, 'HEAD'], include);
  /** @type {{ status: string, path: string }[]} */
  const entries = [];
  for (let i = 0; i + 1 < fields.length; i += 2)
    entries.push({
      status: at(fields, i, 'name-status'),
      path: at(fields, i + 1, 'name-status'),
    });
  return { merged: true, entries };
}

/**
 * @param {string} root
 * @param {import("./lib/bank.mjs").Manifest} manifest
 * @returns {never}
 */
function runCheck(root, manifest) {
  const pinned = fetchBank(manifest.upstream, manifest.ref);
  const headRef = defaultBranch(manifest.upstream);
  const head = fetchBank(manifest.upstream, headRef);

  const atPinned = resolveInclude(pinned, manifest, { strict: false });
  const include = atPinned.include;

  const behind = Number(git(['rev-list', '--count', `${pinned}..${head}`]));
  const moved = behind
    ? byIncludePath(diffFields(['--name-only', pinned, head], include), include)
    : [];
  const atHead = behind
    ? resolveInclude(head, manifest, { strict: false })
    : undefined;
  const entering =
    atHead?.include.filter((path) => !include.includes(path)) ?? [];
  const leaving =
    atHead && include.filter((path) => !atHead.include.includes(path));

  const vendor = gitOrNull(['rev-parse', '--verify', '--quiet', VENDOR_REF]);
  const vendorTree = vendor && gitOrNull(['rev-parse', `${vendor}^{tree}`]);
  const unsynced = vendorTree !== buildFilteredTree(root, pinned, include);
  const local = vendor ? localModifications(vendor, include) : undefined;

  const lines = [
    `bank:     ${manifest.upstream}`,
    `pinned:   ${manifest.ref} (${pinned.slice(0, 8)})`,
    `bank tip: ${headRef} (${head.slice(0, 8)})`,
    '',
  ];

  if (behind)
    lines.push(
      `Behind by ${behind} bank commit${behind === 1 ? '' : 's'}. Subscribed paths that changed in them:`,
      ...moved.map(
        (entry) =>
          `  ${entry.prefix} (${entry.files} file${entry.files === 1 ? '' : 's'})`,
      ),
      '',
      `To take them: point "ref" in ${MANIFEST} at the newest bank tag, then run pnpm bank:sync.`,
      '',
    );

  if (entering.length || leaving?.length)
    lines.push(
      'Bumping to the bank tip also changes what your selection covers:',
      ...entering.map((path) => `  + ${path}`),
      ...(leaving ?? []).map((path) => `  - ${path}`),
      '',
    );

  if (atHead?.missing.length)
    lines.push(
      `Selected packages that do not exist at the bank tip, so a bump would fail: ${atHead.missing.join(', ')}.`,
      '',
    );

  if (atPinned.missing.length)
    lines.push(
      `Selected packages that do not exist at the pinned ref, so pnpm bank:sync will fail: ${atPinned.missing.join(', ')}.`,
      '',
    );

  if (atHead?.unmatched.length)
    lines.push(
      `Bundle paths that match nothing at the bank tip, so a bump would fail: ${describeUnmatched(atHead.unmatched)}.`,
      '',
    );

  if (atPinned.unmatched.length)
    lines.push(
      `Bundle paths that match nothing at the pinned ref, so pnpm bank:sync will fail: ${describeUnmatched(atPinned.unmatched)}.`,
      '',
    );

  if (unsynced)
    lines.push(
      vendor
        ? `${VENDOR_BRANCH} does not hold the pinned ref — run pnpm bank:sync to rebuild it.`
        : `${VENDOR_BRANCH} does not exist — this repo has never synced. Run pnpm bank:sync.`,
      '',
    );

  if (local && !local.merged)
    lines.push(
      `${VENDOR_BRANCH} has never been merged, so local modifications cannot be reported yet.`,
      '',
    );

  if (local?.merged && local.entries.length)
    lines.push(
      'Locally modified vendored paths:',
      ...local.entries.map((entry) => `  ${entry.status}  ${entry.path}`),
      '',
      'Review these and consider contributing them back to the bank — anything generic',
      'here is a fix every other consumer is currently missing.',
      '',
    );

  const clean =
    !behind && !unsynced && (!local || (local.merged && !local.entries.length));

  if (clean)
    console.log(
      `Up to date with ${manifest.ref} (${pinned.slice(0, 8)}) — nothing unpulled, no locally modified vendored paths.`,
    );
  else console.log(lines.join('\n').trimEnd());

  process.exit(behind || unsynced ? EXIT_BEHIND : EXIT_UP_TO_DATE);
}

/**
 * @param {string} root
 * @param {import("./lib/bank.mjs").Manifest} manifest
 */
function runSync(root, manifest) {
  const bankSha = fetchBank(manifest.upstream, manifest.ref);
  const { include, warnings } = resolveInclude(bankSha, manifest);
  for (const warning of warnings)
    console.warn(`bank:sync: warning — ${warning}`);
  const tree = buildFilteredTree(root, bankSha, include);

  const parent = gitOrNull(['rev-parse', '--verify', '--quiet', VENDOR_REF]);
  if (parent && gitOrNull(['rev-parse', `${parent}^{tree}`]) === tree) {
    console.log(
      `${VENDOR_BRANCH} is already at ${manifest.ref} (${bankSha.slice(0, 8)}) — nothing to sync.`,
    );
    return;
  }

  const commit = git([
    'commit-tree',
    tree,
    ...(parent ? ['-p', parent] : []),
    '-m',
    vendorCommitMessage(bankSha, manifest, include),
  ]);
  git(['update-ref', VENDOR_REF, commit, ...(parent ? [parent] : [])]);

  console.log(
    [
      `${VENDOR_BRANCH} ${parent ? 'updated' : 'created'}: ${commit.slice(0, 8)} — bank ${manifest.ref} (${bankSha.slice(0, 8)}), ${include.length} resolved path(s).`,
      '',
      'Nothing has been merged. On your working branch, run:',
      '',
      `  git merge${parent ? '' : ' --allow-unrelated-histories'} ${VENDOR_BRANCH}`,
      '',
    ].join('\n'),
  );
}

function main() {
  const args = process.argv.slice(2);
  const unknown = args.filter((arg) => arg !== '--check');
  if (unknown.length)
    return fail(
      `unknown argument${unknown.length === 1 ? '' : 's'} ${unknown.join(' ')} — usage: bank:sync [--check]`,
    );

  const root = enterRepoRoot();
  const manifest = readManifest(root);
  if (args.includes('--check')) runCheck(root, manifest);
  else runSync(root, manifest);
}

try {
  main();
} catch (error) {
  if (!(error instanceof BankError)) throw error;
  console.error(`bank:sync: ${error.message}`);
  process.exit(EXIT_ERROR);
}
