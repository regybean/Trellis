#!/usr/bin/env node
// @ts-check
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { gitOrNull, repoRoot } from './lib/bank.mjs';

const rootArg = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
const ROOT = rootArg ? resolve(rootArg) : repoRoot();
const PATHS_FILE = 'bank.paths.json';

if (!existsSync(join(ROOT, PATHS_FILE))) {
  console.log(`check-bank-tokens: no ${PATHS_FILE} — this repo is not a bank.`);
  process.exit(0);
}

/** @type {{ exclude: { path: string }[] }} */
const inventory = JSON.parse(readFileSync(join(ROOT, PATHS_FILE), 'utf8'));

const ALLOWED = new Set(['docs/bank.md']);

const ROOT_MANIFEST = 'package.json';

const SANCTIONED_DANGLING =
  'A root package.json script entry is one line the consumer deletes, and the ' +
  'bank documents it as dangling. A script body is not — derive the app there.';

/**
 * @param {string} text
 * @returns {Set<number>}
 */
function scriptEntryLines(text) {
  /** @type {{ scripts?: Record<string, unknown> }} */
  const parsed = JSON.parse(text);
  const keys = new Set(Object.keys(parsed.scripts ?? {}));
  /** @type {Set<number>} */
  const lines = new Set();

  let inScripts = false;

  for (const [index, line] of text.split('\n').entries()) {
    if (inScripts && /^ {2}\S/.test(line)) break;
    if (inScripts) {
      const key = /^ {4}"([^"]+)"\s*:/.exec(line)?.[1];
      if (key !== undefined && keys.has(key)) lines.add(index + 1);
      continue;
    }
    if (/^ {2}"scripts"\s*:\s*\{\s*$/.test(line)) inScripts = true;
  }

  return lines;
}

const TEXT = new Set([
  'bash',
  'cjs',
  'css',
  'cts',
  'hbs',
  'js',
  'json',
  'jsonc',
  'jsx',
  'md',
  'mdx',
  'mermaid',
  'mjs',
  'mts',
  'patch',
  'sh',
  'toml',
  'ts',
  'tsx',
  'txt',
  'yaml',
  'yml',
  'zsh',
]);

const tracked = execFileSync('git', ['ls-files', '-z'], {
  cwd: ROOT,
  encoding: 'utf8',
})
  .split('\0')
  .filter(Boolean);

/**
 * @param {string} path
 * @returns {boolean}
 */
const distributable = (path) =>
  !inventory.exclude.some(
    (entry) => path === entry.path || path.startsWith(`${entry.path}/`),
  );

/**
 * @returns {string[]}
 */
function identity() {
  const tokens = new Set();

  const remote = gitOrNull(['-C', ROOT, 'remote', 'get-url', 'origin']);
  const slug = remote?.match(/(?:[/:])([^/:]+)\/([^/]+?)(?:\.git)?\/?$/);
  if (slug?.[1] && slug[2]) {
    tokens.add(slug[1]);
    tokens.add(slug[2]);
  } else {
    tokens.add(ROOT.split('/').pop() ?? '');
  }

  for (const path of tracked) {
    const app = /^apps\/([\w.-]+)\/package\.json$/.exec(path)?.[1];
    if (app === undefined) continue;
    tokens.add(app);
    const name = /"name"\s*:\s*"([^"]+)"/.exec(
      readFileSync(join(ROOT, path), 'utf8'),
    )?.[1];
    if (name) tokens.add(name);
  }

  tokens.delete('');
  return [...tokens].sort();
}

const tokens = identity();

/**
 * @param {string} token
 * @returns {RegExp}
 */
const pattern = (token) =>
  new RegExp(
    `(?<!\\w)${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\w)`,
    'gi',
  );

const patterns = tokens.map((token) => ({ token, match: pattern(token) }));

/**
 * @returns {Set<string>}
 */
function workspaceScopes() {
  /** @type {Set<string>} */
  const scopes = new Set();

  for (const path of tracked) {
    if (!path.endsWith('package.json')) continue;
    const name = /"name"\s*:\s*"@([\w.-]+)\//.exec(
      readFileSync(join(ROOT, path), 'utf8'),
    )?.[1];
    if (name) scopes.add(name.toLowerCase());
  }

  return scopes;
}

const SCOPES = workspaceScopes();

/**
 * @param {string} line
 * @returns {[number, number][]}
 */
function exemptSpans(line) {
  /** @type {[number, number][]} */
  const spans = [];

  for (const match of line.matchAll(/@([\w.-]+)\/[\w.-]+/g)) {
    if (SCOPES.has((match[1] ?? '').toLowerCase())) continue;
    spans.push([match.index, match.index + match[0].length]);
  }

  for (const match of line.matchAll(/\$\{[A-Za-z_]\w*:?[-=]([^}]*)\}/g)) {
    const end = match.index + match[0].length - 1;
    spans.push([end - (match[1] ?? '').length, end]);
  }

  return spans;
}

/** @type {string[]} */
const findings = [];

for (const path of tracked) {
  if (ALLOWED.has(path) || !distributable(path)) continue;
  if (!TEXT.has(path.split('.').pop()?.toLowerCase() ?? '')) continue;
  if (lstatSync(join(ROOT, path)).isSymbolicLink()) continue;

  const text = readFileSync(join(ROOT, path), 'utf8');
  const exempt = path === ROOT_MANIFEST ? scriptEntryLines(text) : new Set();

  for (const [index, line] of text.split('\n').entries()) {
    if (exempt.has(index + 1)) continue;
    const spans = exemptSpans(line);
    const named = patterns
      .filter(({ match }) => {
        match.lastIndex = 0;
        return [...line.matchAll(match)].some(
          (hit) =>
            !spans.some(([from, to]) => hit.index >= from && hit.index < to),
        );
      })
      .map(({ token }) => token);
    for (const token of named) {
      if (named.some((other) => other !== token && other.includes(token))) {
        continue;
      }
      findings.push(`${path}:${index + 1}: names \`${token}\``);
    }
  }
}

if (findings.length === 0) {
  console.log(
    `check-bank-tokens: nothing distributable names ${tokens.join(', ')}.`,
  );
  process.exit(0);
}

for (const finding of findings) console.error(`  error: ${finding}`);

console.error(
  `check-bank-tokens: ${findings.length} distributable lines name ${tokens.join(', ')}. ` +
    `Content a consumer receives describes the mechanism, not this repo. ` +
    `${SANCTIONED_DANGLING}`,
);
process.exit(1);
