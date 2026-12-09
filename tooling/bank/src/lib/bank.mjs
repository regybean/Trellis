// @ts-check
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const MANIFEST = 'bank.manifest.json';
export const VENDOR_BRANCH = 'vendor/bank';
export const VENDOR_REF = `refs/heads/${VENDOR_BRANCH}`;

const FETCH_NS = 'refs/bank-sync';

export class BankError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = 'BankError';
  }
}

/**
 * @param {string} message
 * @returns {never}
 */
export function fail(message) {
  throw new BankError(message);
}

/**
 * @template T
 * @param {ArrayLike<T | undefined>} list
 * @param {number} index
 * @param {string} what
 * @returns {T}
 */
export function at(list, index, what) {
  return (
    list[index] ??
    fail(`${what}: no entry ${index} — the format is not what this expects`)
  );
}

/**
 * @param {string} value
 * @param {string} what
 * @returns {string}
 */
export function notAnOption(value, what) {
  if (value.startsWith('-'))
    return fail(
      `${what} ${JSON.stringify(value)} starts with "-", which git reads as an option rather than a value`,
    );
  return value;
}

/**
 * @param {string[]} args
 * @param {import("node:child_process").ExecFileSyncOptions & { input?: string }} [options]
 * @returns {string}
 */
export function git(args, options = {}) {
  return String(
    execFileSync('git', args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      ...options,
      encoding: 'utf8',
    }),
  ).trim();
}

/**
 * @param {string[]} args
 * @param {import("node:child_process").ExecFileSyncOptions & { input?: string }} [options]
 * @returns {string | undefined}
 */
export function gitOrNull(args, options = {}) {
  try {
    return git(args, options);
  } catch {
    return undefined;
  }
}

/**
 * @param {string} path
 * @param {string} prefix
 */
export const under = (path, prefix) =>
  path === prefix || path.startsWith(`${prefix}/`);

/**
 * @param {string} entry
 * @param {string} what
 * @returns {string}
 */
export function repoRelative(entry, what) {
  const trimmed = entry.trim();
  const body = trimmed.startsWith('./') ? trimmed.slice(2) : trimmed;

  let end = body.length;
  while (end > 0 && body[end - 1] === '/') end -= 1;
  const path = body.slice(0, end);

  if (path === '' || path.startsWith('/') || path.split('/').includes('..'))
    return fail(`${what} ${JSON.stringify(entry)} is not a repo-relative path`);
  return path;
}

/**
 * @typedef {object} Manifest
 * @property {string} upstream
 * @property {string} ref
 * @property {string[]} packages
 * @property {string[]} bundles
 * @property {string[]} omit
 * @property {string[]} contributable
 */

/**
 * @param {string} root
 * @returns {Manifest}
 */
export function readManifest(root) {
  return (
    readManifestIfAny(root) ??
    fail(`no ${MANIFEST} at ${root} — a consumer repo pins its bank there.`)
  );
}

/**
 * @param {string} root
 * @returns {Manifest | undefined}
 */
export function readManifestIfAny(root) {
  const path = join(root, MANIFEST);
  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
      return undefined;
    return fail(`cannot read ${path}: ${String(error)}`);
  }

  /** @type {Record<string, unknown>} */
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return fail(`${MANIFEST} is not valid JSON: ${String(error)}`);
  }

  /** @param {string} field */
  const str = (field) => {
    const value = parsed[field];
    if (typeof value !== 'string' || value.trim() === '')
      return fail(`${MANIFEST}: "${field}" must be a non-empty string`);
    return value.trim();
  };

  /**
   * @param {string} field
   * @returns {string[]}
   */
  const strings = (field) => {
    const value = parsed[field] ?? [];
    if (
      !Array.isArray(value) ||
      value.some((entry) => typeof entry !== 'string')
    )
      return fail(`${MANIFEST}: "${field}" must be an array of strings`);
    return value;
  };

  if ('include' in parsed)
    return fail(
      `${MANIFEST}: "include" is no longer authored — name what you take in "packages" (e.g. "@acme/ui") and "bundles", and bank:sync resolves the paths at "ref". See docs/bank.md.`,
    );

  return {
    upstream: notAnOption(str('upstream'), `${MANIFEST}: "upstream"`),
    ref: notAnOption(str('ref'), `${MANIFEST}: "ref"`),
    packages: strings('packages'),
    bundles: strings('bundles'),
    omit: strings('omit').map((entry) =>
      repoRelative(entry, `${MANIFEST}: "omit" entry`),
    ),
    contributable: strings('contributable').map((entry) =>
      repoRelative(entry, `${MANIFEST}: "contributable" entry`),
    ),
  };
}

/**
 * @param {string} root
 * @param {Manifest} manifest
 * @param {{ replace?: boolean }} [options]
 * @returns {string}
 */
export function writeManifest(root, manifest, { replace = false } = {}) {
  const path = join(root, MANIFEST);
  const body = `${JSON.stringify(
    {
      upstream: manifest.upstream,
      ref: manifest.ref,
      packages: manifest.packages,
      bundles: manifest.bundles,
      omit: manifest.omit,
      contributable: manifest.contributable,
    },
    null,
    2,
  )}\n`;

  try {
    writeFileSync(path, body, { flag: replace ? 'w' : 'wx' });
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'EEXIST')
      throw error;
    return fail(
      `${MANIFEST} already exists at ${root} — edit it, or re-run with --force to replace it. Nothing has been written.`,
    );
  }

  return path;
}

/**
 * @param {string} upstream
 * @param {string} ref
 * @returns {string}
 */
export function fetchBank(upstream, ref) {
  notAnOption(upstream, 'upstream');
  notAnOption(ref, 'ref');

  if (
    gitOrNull(['fetch', '--no-tags', '--quiet', upstream, ref]) !== undefined
  ) {
    const sha = gitOrNull([
      'rev-parse',
      '--verify',
      '--quiet',
      'FETCH_HEAD^{commit}',
    ]);
    if (sha) return sha;
  }

  gitOrNull([
    'fetch',
    '--quiet',
    '--force',
    upstream,
    `+refs/heads/*:${FETCH_NS}/heads/*`,
    `+refs/tags/*:${FETCH_NS}/tags/*`,
  ]);

  for (const candidate of [
    `${FETCH_NS}/heads/${ref}`,
    `${FETCH_NS}/tags/${ref}`,
    ref,
  ]) {
    const sha = gitOrNull([
      'rev-parse',
      '--verify',
      '--quiet',
      `${candidate}^{commit}`,
    ]);
    if (sha) return sha;
  }

  return fail(
    `cannot resolve ref "${ref}" at ${upstream} — check the "ref" in ${MANIFEST}`,
  );
}

/**
 * @param {string} upstream
 * @returns {string}
 */
export function defaultBranch(upstream) {
  notAnOption(upstream, 'upstream');

  const symref = gitOrNull(['ls-remote', '--symref', upstream, 'HEAD']);
  return symref?.match(/^ref: refs\/heads\/(\S+)\s+HEAD$/m)?.[1] ?? 'HEAD';
}

/**
 * @param {string} bankSha
 * @param {Manifest} manifest
 * @param {string[]} include
 * @returns {string}
 */
export function vendorCommitMessage(bankSha, manifest, include) {
  /**
   * @param {string} label
   * @param {string[]} entries
   */
  const section = (label, entries) =>
    entries.length ? [`${label}:`, ...entries.map((e) => `  - ${e}`)] : [];

  return [
    `vendor: bank@${bankSha.slice(0, 8)}`,
    '',
    `upstream: ${manifest.upstream}`,
    `ref: ${manifest.ref}`,
    `commit: ${bankSha}`,
    ...section('packages', manifest.packages),
    ...section('bundles', manifest.bundles),
    ...section('omit', manifest.omit),
    ...section('include', include),
  ].join('\n');
}

/**
 * @param {string} commit
 * @returns {string | undefined}
 */
export function vendorBankSha(commit) {
  const message = gitOrNull(['log', '-1', '--format=%B', commit]);
  return message?.match(/^commit: ([0-9a-f]{40})$/m)?.[1];
}

/**
 * @param {string} upstream
 * @returns {string | undefined}
 */
export function githubSlug(upstream) {
  const match = upstream.match(
    /^(?:https?:\/\/|git@|ssh:\/\/git@)github\.com[/:]([^/]+)\/(.+?)(?:\.git)?\/?$/,
  );
  return match ? `${match[1]}/${match[2]}` : undefined;
}

/**
 * @returns {string}
 */
export function repoRoot() {
  return (
    gitOrNull(['rev-parse', '--show-toplevel']) ??
    fail('not inside a git repository')
  );
}

/**
 * @returns {string}
 */
export function enterRepoRoot() {
  const root = repoRoot();
  process.chdir(root);
  return root;
}
