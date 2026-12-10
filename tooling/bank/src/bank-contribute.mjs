#!/usr/bin/env node
// @ts-check
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';

import {
  at,
  BankError,
  defaultBranch,
  enterRepoRoot,
  fail,
  git,
  githubSlug,
  gitOrNull,
  MANIFEST,
  notAnOption,
  readManifest,
  repoRelative,
  under,
  VENDOR_BRANCH,
  VENDOR_REF,
  vendorBankSha,
} from './lib/bank.mjs';

const EXIT_ERROR = 1;

const CONFIRMATION = 'contribute';

/**
 * @param {string[]} args
 * @returns {string[]}
 */
function requestedPaths(args) {
  const options = args.filter((arg) => arg.startsWith('-'));
  if (options.length)
    return fail(
      [
        `unknown option${options.length === 1 ? '' : 's'} ${options.join(' ')} — usage: bank:contribute <path> [<path>...]`,
        '',
        'There is no flag to skip the confirmation. A human reads the diff, every time.',
      ].join('\n'),
    );

  const paths = args.map((arg) => repoRelative(arg, 'path'));
  if (paths.length === 0)
    return fail('usage: pnpm bank:contribute <path> [<path>...]');
  return paths;
}

/**
 * @param {string[]} paths
 * @param {import("./lib/bank.mjs").Manifest} manifest
 */
function assertContributable(paths, manifest) {
  if (manifest.contributable.length === 0)
    return fail(
      [
        `"contributable" in ${MANIFEST} is empty, so there is nothing this repo may contribute.`,
        '',
        'That is the default and it fails closed on purpose. Back-flow is opt-in one',
        'path at a time, by a human who has read that path and decided it is generic',
        'enough to publish to a public repo.',
        '',
        `Add the path to "contributable" in ${MANIFEST} first, then run this again.`,
        'Layer is not the test: a shared/ package can still be tied to your domain.',
      ].join('\n'),
    );

  const refused = paths.filter(
    (path) => !manifest.contributable.some((prefix) => under(path, prefix)),
  );
  if (refused.length)
    return fail(
      [
        `not in the "contributable" allowlist: ${refused.join(', ')}`,
        '',
        `Allowed today: ${manifest.contributable.join(', ')}`,
        '',
        `Add the path to "contributable" in ${MANIFEST} if it is genuinely generic.`,
        'Read it first — the allowlist is the only thing standing between your',
        "client's code and a public repo.",
      ].join('\n'),
    );
}

/**
 * @returns {{ base: string, bankSha: string }}
 */
function patchBase() {
  const vendor = gitOrNull(['rev-parse', '--verify', '--quiet', VENDOR_REF]);
  if (!vendor)
    return fail(
      `${VENDOR_BRANCH} does not exist — this repo has never synced, so there is no bank content to diff against. Run pnpm bank:sync.`,
    );

  const base = gitOrNull(['merge-base', 'HEAD', vendor]);
  if (!base)
    return fail(
      `${VENDOR_BRANCH} has never been merged into this branch, so there is no common base to diff against. Merge it first.`,
    );

  const bankSha = vendorBankSha(base);
  if (!bankSha)
    return fail(
      `the vendor commit ${base.slice(0, 8)} records no bank commit, so it was not written by bank:sync. ${VENDOR_BRANCH} must hold upstream content only.`,
    );

  return { base, bankSha };
}

/**
 * @param {string} base
 * @param {string[]} paths
 * @returns {string}
 */
function buildPatch(base, paths) {
  const dirty = git(['status', '--porcelain', '--', ...paths]);
  if (dirty)
    return fail(
      [
        'uncommitted changes under the requested path(s):',
        dirty,
        '',
        'Commit or stash them first. The patch is built from committed history, so',
        'what you review here is exactly what the PR would carry.',
      ].join('\n'),
    );

  return String(
    execFileSync('git', ['diff', '--binary', base, 'HEAD', '--', ...paths], {
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['pipe', 'pipe', 'pipe'],
    }),
  );
}

/**
 * @param {string} root
 * @param {string} patch
 */
function scanPatch(root, patch) {
  const config = join(root, '.gitleaks.toml');
  const result = spawnSync(
    'gitleaks',
    [
      'stdin',
      '--no-banner',
      '--redact',
      ...(existsSync(config) ? ['--config', config] : []),
    ],
    { input: patch, encoding: 'utf8' },
  );

  if (result.error)
    return fail(
      [
        `gitleaks could not be run (${result.error.message}).`,
        '',
        'The secret scan is not optional on the way out. Install it and try again:',
        '  brew install gitleaks',
      ].join('\n'),
    );

  if (result.status !== 0)
    return fail(
      [
        'gitleaks flagged the diff. Nothing has been opened.',
        '',
        [result.stdout, result.stderr]
          .map((stream) => String(stream ?? '').trim())
          .filter(Boolean)
          .join('\n'),
      ]
        .join('\n')
        .trimEnd(),
    );
}

/**
 * @param {string[]} paths
 */
async function confirm(paths) {
  console.log(
    [
      '',
      `The diff above is what would be published to a public repo, from ${paths.join(', ')}.`,
      '',
      'gitleaks found no credentials in it. It does not catch client context:',
      'internal ticket numbers, client domain terms, hostnames, names of people.',
      'Those are not secrets and they are still not yours to publish. Read the diff.',
      '',
    ].join('\n'),
  );

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(
      `Type "${CONFIRMATION}" to open the PR, or anything else to abort: `,
    );
    if (answer.trim() !== CONFIRMATION)
      return fail('aborted — nothing was opened.');
  } finally {
    rl.close();
  }
}

/**
 * @param {object} args
 * @param {import("./lib/bank.mjs").Manifest} args.manifest
 * @param {string} args.bankSha
 * @param {string[]} args.paths
 * @param {string} args.patch
 */
function openPullRequest({ manifest, bankSha, paths, patch }) {
  const head = git(['rev-parse', '--short', 'HEAD']);
  const first = at(paths, 0, 'contributed path');
  const branch = `contribute/${first.replace(/[^A-Za-z0-9._-]+/g, '-')}-${head}`;
  const base = defaultBranch(manifest.upstream);
  const title = `contribute ${paths.join(', ')} from a consumer`;
  const body = [
    `Back-flow from a repo consuming this bank, opened with \`pnpm bank:contribute\`.`,
    '',
    `- Based on bank commit \`${bankSha}\`, the commit this consumer last merged.`,
    `- Paths: ${paths.map((path) => `\`${path}\``).join(', ')}`,
    `- The consumer listed each of these in \`contributable\`, a human read the diff,`,
    '  and gitleaks found no credentials in it.',
    '',
    'Reviewer: gitleaks does not catch client context. Read the diff for internal',
    'ticket numbers, domain terms and hostnames that are not secrets and still do',
    'not belong in a public repo.',
  ].join('\n');

  const work = mkdtempSync(join(tmpdir(), 'bank-contribute-'));
  const clone = join(work, 'bank');
  git(['clone', '--quiet', notAnOption(manifest.upstream, 'upstream'), clone]);
  git(['checkout', '--quiet', '-b', branch, bankSha], { cwd: clone });
  git(['apply', '--index', '--whitespace=nowarn', '-'], {
    cwd: clone,
    input: patch,
  });
  git(['commit', '--quiet', '-m', `${title}\n\n${body}`], { cwd: clone });

  if (
    gitOrNull(['push', '--quiet', 'origin', branch], { cwd: clone }) ===
    undefined
  )
    return fail(
      [
        `could not push ${branch} to ${manifest.upstream} — you may not have write access.`,
        '',
        'The commit is prepared and waiting here:',
        `  ${clone}`,
        '',
        'Push it to a fork you can write to, then open the PR from there:',
        `  git -C ${clone} remote add fork <your-fork-url>`,
        `  git -C ${clone} push fork ${branch}`,
      ].join('\n'),
    );

  const slug = githubSlug(manifest.upstream);
  if (!slug)
    return console.log(
      [
        `Pushed ${branch} to ${manifest.upstream}.`,
        '',
        `The bank is not on GitHub, so open the PR against ${base} yourself.`,
      ].join('\n'),
    );

  execFileSync(
    'gh',
    [
      'pr',
      'create',
      '--repo',
      slug,
      '--base',
      base,
      '--head',
      branch,
      '--title',
      title,
      '--body',
      body,
    ],
    { stdio: 'inherit' },
  );
}

async function main() {
  const paths = requestedPaths(process.argv.slice(2));
  const root = enterRepoRoot();
  const manifest = readManifest(root);

  assertContributable(paths, manifest);

  const { base, bankSha } = patchBase();
  const patch = buildPatch(base, paths);
  if (patch.trim() === '') {
    console.log(
      `Nothing to contribute — ${paths.join(', ')} matches the bank at ${bankSha.slice(0, 8)}.`,
    );
    return;
  }

  console.log(patch);
  scanPatch(root, patch);
  await confirm(paths);
  openPullRequest({ manifest, bankSha, paths, patch });
}

try {
  await main();
} catch (error) {
  if (!(error instanceof BankError)) throw error;
  console.error(`bank:contribute: ${error.message}`);
  process.exit(EXIT_ERROR);
}
