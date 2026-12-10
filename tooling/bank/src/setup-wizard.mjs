#!/usr/bin/env node
// @ts-check
import { emitKeypressEvents } from 'node:readline';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';

import {
  bankOffer,
  closurePreview,
  resolveInclude,
} from './lib/bank-closure.mjs';
import {
  at,
  BankError,
  enterRepoRoot,
  fail,
  fetchBank,
  MANIFEST,
  readManifestIfAny,
  writeManifest,
} from './lib/bank.mjs';

const EXIT_ERROR = 1;

const USAGE = `usage: node tooling/bank/src/setup-wizard.mjs [--list] --upstream <git url> --ref <bank tag> [--packages <names>] [--bundles <names>] [--force] — or no arguments at all, on a terminal, for the picker`;

/**
 * @typedef {object} Options
 * @property {string} upstream
 * @property {string} ref
 * @property {string[]} packages
 * @property {string[]} bundles
 * @property {boolean} force
 */

/**
 * @param {string[]} args
 */
function parseFlags(args) {
  try {
    return parseArgs({
      args,
      allowPositionals: false,
      options: {
        upstream: { type: 'string' },
        ref: { type: 'string' },
        packages: { type: 'string', multiple: true },
        bundles: { type: 'string', multiple: true },
        list: { type: 'boolean' },
        force: { type: 'boolean' },
      },
    }).values;
  } catch (error) {
    return fail(
      `${error instanceof Error ? error.message : String(error)} — ${USAGE}`,
    );
  }
}

/**
 * @param {string} flag
 * @param {string | undefined} value
 * @returns {string}
 */
const required = (flag, value) =>
  value?.trim() || fail(`--${flag} is required — ${USAGE}`);

/**
 * @param {string[] | undefined} entries
 * @returns {string[]}
 */
const names = (entries) =>
  [
    ...new Set(
      (entries ?? [])
        .flatMap((entry) => entry.split(','))
        .map((name) => name.trim())
        .filter(Boolean),
    ),
  ].sort();

/**
 * @param {string} description
 * @param {number} [width]
 */
const summarise = (description, width = 64) => {
  const sentence = description.split(/(?<=\.)\s/)[0] ?? '';
  return sentence.length > width
    ? `${sentence.slice(0, width - 1).trimEnd()}…`
    : sentence;
};

/**
 * @param {string} line
 * @param {number} width
 */
const truncate = (line, width) =>
  line.length > width ? `${line.slice(0, width - 1)}…` : line;

/**
 * @param {import("./lib/bank-closure.mjs").Offer} offer
 */
const nameColumn = (offer) =>
  Math.max(
    ...offer.layers.flatMap(({ packages }) =>
      packages.map((pkg) => pkg.name.length),
    ),
    ...offer.bundles.map((bundle) => bundle.name.length),
    0,
  );

/**
 * @param {import("./lib/bank-closure.mjs").Offer} offer
 * @param {{ ref: string, sha: string }} at
 * @returns {string[]}
 */
function offerLines(offer, { ref, sha }) {
  const column = nameColumn(offer);

  return [
    `The bank at ${ref} (${sha.slice(0, 8)}) offers:`,
    ...offer.layers.flatMap(({ layer, packages }) => [
      '',
      `${layer}/`,
      ...packages.map((pkg) => `  ${pkg.name.padEnd(column)}  ${pkg.path}`),
    ]),
    '',
    'bundles',
    ...offer.bundles.map(
      (bundle) =>
        `  ${bundle.name.padEnd(column)}  ${bundle.alwaysIncluded ? 'always included — ' : ''}${summarise(bundle.description)}`,
    ),
    '',
    'Name any of these with --packages and --bundles, or run the wizard with no',
    'arguments to pick them off a menu. Nothing has been written.',
    '',
  ];
}

const ANSI = {
  hideCursor: '\x1b[?25l',
  showCursor: '\x1b[?25h',
  clearDown: '\x1b[0J',
  /** @param {number} n */
  up: (n) => (n > 0 ? `\x1b[${n}A` : ''),
};

const PREVIEW_ROWS = 8;

/**
 * @typedef {object} Row
 * @property {"heading" | "choice"} kind
 * @property {string} label
 * @property {string} [detail]
 * @property {"package" | "bundle"} [group]
 * @property {string} [fixed]
 */

/**
 * @param {import("./lib/bank-closure.mjs").Offer} offer
 * @param {import("./lib/bank-closure.mjs").Preview} preview
 * @returns {Row[]}
 */
function menuRows(offer, preview) {
  return [
    ...offer.layers.flatMap(({ layer, packages }) => [
      /** @type {Row} */ ({ kind: 'heading', label: `${layer}/` }),
      ...packages.map(
        (pkg) =>
          /** @type {Row} */ ({
            kind: 'choice',
            group: 'package',
            label: pkg.name,
            detail: pkg.path,
          }),
      ),
    ]),
    /** @type {Row} */ ({ kind: 'heading', label: 'bundles' }),
    ...offer.bundles.map(
      (bundle) =>
        /** @type {Row} */ ({
          kind: 'choice',
          group: 'bundle',
          label: bundle.name,
          detail: summarise(bundle.description, 48),
          fixed: bundle.alwaysIncluded
            ? 'always included'
            : bundle.name === 'infra' && preview.infra
              ? 'selected by your closure'
              : undefined,
        }),
    ),
  ];
}

/**
 * @param {import("./lib/bank-closure.mjs").Preview} preview
 * @returns {string[]}
 */
function previewLines(preview) {
  const shown = preview.pulled.slice(0, PREVIEW_ROWS);
  const column = Math.max(...shown.map((pkg) => pkg.name.length), 0);

  return [
    '',
    preview.pulled.length
      ? `Pulled in by your selection (${preview.pulled.length}):`
      : 'Nothing pulled in yet.',
    ...shown.map(
      (pkg) =>
        `  ${pkg.name.padEnd(column)}  required by ${pkg.reasons.join(', ')}`,
    ),
    ...(preview.pulled.length > shown.length
      ? [`  … and ${preview.pulled.length - shown.length} more`]
      : []),
    ...(preview.infra
      ? ['  The infra bundle comes too — a package here declares acme.infra.']
      : []),
  ];
}

/**
 * @param {import("./lib/bank-closure.mjs").Offer} offer
 * @param {string} header
 * @returns {Promise<{ packages: string[], bundles: string[] }>}
 */
async function pickSelection(offer, header) {
  /** @type {Set<string>} */ const packages = new Set();
  /** @type {Set<string>} */ const bundles = new Set();
  const column = nameColumn(offer);

  const current = () => {
    const preview = closurePreview(offer, [...packages]);
    return { preview, rows: menuRows(offer, preview) };
  };

  let cursor = current().rows.findIndex((row) => row.kind === 'choice');
  let top = 0;
  let printed = 0;

  /**
   * @param {Row[]} rows
   * @param {import("./lib/bank-closure.mjs").Preview} preview
   * @returns {string[]}
   */
  function frame(rows, preview) {
    const width = (process.stdout.columns || 80) - 1;
    const head = [header, ''];
    const tail = previewLines(preview);
    const room = Math.max(
      3,
      (process.stdout.rows || 24) - head.length - tail.length - 2,
    );

    if (cursor < top) top = cursor;
    if (cursor >= top + room) top = cursor - room + 1;
    top = Math.max(0, Math.min(top, rows.length - room));

    /** @param {Row} row */
    const chosen = (row) =>
      (row.group === 'package' ? packages : bundles).has(row.label);

    return [
      ...head,
      ...rows.slice(top, top + room).map((row, offset) => {
        if (row.kind === 'heading') return truncate(row.label, width);
        const box = row.fixed || chosen(row) ? '[x]' : '[ ]';
        const note = row.fixed ? `(${row.fixed}) ` : '';
        return truncate(
          `${top + offset === cursor ? '>' : ' '} ${box} ${row.label.padEnd(column)}  ${note}${row.detail ?? ''}`,
          width,
        );
      }),
      rows.length > room ? `  … ${rows.length - room} more, keep going` : '',
      ...tail.map((line) => truncate(line, width)),
    ];
  }

  const render = () => {
    const { rows, preview } = current();
    const lines = frame(rows, preview);
    process.stdout.write(
      `${ANSI.up(printed)}\r${ANSI.clearDown}${lines.join('\n')}\n`,
    );
    printed = lines.length;
  };

  /** @param {number} delta */
  const move = (delta) => {
    const { rows } = current();
    for (
      let next = cursor + delta;
      next >= 0 && next < rows.length;
      next += delta
    ) {
      if (at(rows, next, 'menu row').kind === 'choice') {
        cursor = next;
        return;
      }
    }
  };

  const toggle = () => {
    const row = at(current().rows, cursor, 'menu row');
    if (row.kind !== 'choice' || row.fixed) return;
    const set = row.group === 'package' ? packages : bundles;
    if (!set.delete(row.label)) set.add(row.label);
  };

  /** @type {(chunk: string, key: { name?: string, ctrl?: boolean }) => void} */
  let onKey = () => {};
  const onResize = () => render();

  emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdout.write(ANSI.hideCursor);

  try {
    await new Promise((resolve, reject) => {
      onKey = (_chunk, key) => {
        try {
          if (key.ctrl && key.name === 'c')
            return reject(
              new BankError(`cancelled — no ${MANIFEST} has been written.`),
            );
          if (key.name === 'return' || key.name === 'enter')
            return resolve(undefined);
          if (key.name === 'up' || key.name === 'k') move(-1);
          else if (key.name === 'down' || key.name === 'j') move(1);
          else if (key.name === 'space') toggle();
          else return;
          render();
        } catch (error) {
          reject(error);
        }
      };

      process.stdin.on('keypress', onKey);
      process.stdout.on('resize', onResize);
      render();
    });
  } finally {
    process.stdin.off('keypress', onKey);
    process.stdout.off('resize', onResize);
    if (process.stdin.isTTY) process.stdin.setRawMode(false);
    process.stdin.pause();
    process.stdout.write(ANSI.showCursor);
  }

  return { packages: [...packages].sort(), bundles: [...bundles].sort() };
}

/**
 * @param {string} question
 */
async function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } catch (error) {
    if (!(error instanceof Error) || error.name !== 'AbortError') throw error;
    return fail(`cancelled — no ${MANIFEST} has been written.`);
  } finally {
    rl.close();
  }
}

/**
 * @param {string} root
 * @param {Options} options
 * @param {string} sha
 * @param {import("./lib/bank-closure.mjs").Offer} offer
 * @param {(manifest: import("./lib/bank.mjs").Manifest, include: string[]) => Promise<boolean>} [confirm]
 */
async function authorManifest(root, options, sha, offer, confirm) {
  const existing = options.force ? readManifestIfAny(root) : undefined;

  const always = offer.bundles
    .filter((bundle) => bundle.alwaysIncluded)
    .map((bundle) => bundle.name);
  const dropped = options.bundles.filter((name) => always.includes(name));
  if (dropped.length)
    console.log(
      `Not recording ${dropped.join(', ')} — always included, so it cannot be a choice.`,
    );

  const manifest = {
    upstream: options.upstream,
    ref: options.ref,
    packages: options.packages,
    bundles: options.bundles.filter((name) => !always.includes(name)),
    omit: existing?.omit ?? [],
    contributable: existing?.contributable ?? [],
  };

  const { include, warnings } = resolveInclude(sha, manifest);
  for (const warning of warnings) console.log(warning);

  if (confirm && !(await confirm(manifest, include))) {
    console.log(`Backed out — no ${MANIFEST} written.`);
    return;
  }

  writeManifest(root, manifest, { replace: options.force });

  const kept = manifest.omit.length + manifest.contributable.length;
  console.log(
    [
      `${MANIFEST} written: ${manifest.packages.length} package(s), ${manifest.bundles.length} chosen bundle(s).`,
      ...(kept
        ? [
            `Kept "omit" (${manifest.omit.length}) and "contributable" (${manifest.contributable.length}) from the manifest it replaced — a selection cannot reconstruct either.`,
          ]
        : []),
      `At ${options.ref} (${sha.slice(0, 8)}) that selection covers ${include.length} path(s), resolved again on every sync.`,
      '',
      'Nothing has been copied. To take the files:',
      '',
      '  node tooling/bank/src/bank-sync.mjs',
      '  git merge --allow-unrelated-histories vendor/bank',
      '',
      'Then wire each package in by reading its ADAPTER.md.',
      '',
    ].join('\n'),
  );
}

/**
 * @param {string} root
 * @param {boolean} force
 */
async function runPicker(root, force) {
  if (!force && readManifestIfAny(root))
    fail(
      `${MANIFEST} already exists at ${root} — edit it, or re-run with --force to replace it. Nothing has been written.`,
    );

  console.log(
    [
      'Setting up a bank consumer. Two questions, then a menu.',
      '',
      "The bank's canonical branch is main, and known-good sync points are tagged",
      'bank/YYYY-MM-DD — pin a tag rather than a branch. To see them:',
      '',
      "  git ls-remote --tags <bank url> 'refs/tags/bank/*'",
      '',
    ].join('\n'),
  );

  const upstream =
    (await ask('Bank git URL: ')) ||
    fail(`no bank URL given — nothing has been written. ${USAGE}`);
  const ref =
    (await ask('Bank ref (a tag like bank/2026-08-26): ')) ||
    fail(`no bank ref given — nothing has been written. ${USAGE}`);

  const sha = fetchBank(upstream, ref);
  const offer = bankOffer(sha);

  const selection = await pickSelection(
    offer,
    `${ref} (${sha.slice(0, 8)}) — ↑/↓ moves, space toggles, enter confirms, Ctrl-C aborts.`,
  );

  await authorManifest(
    root,
    { upstream, ref, ...selection, force },
    sha,
    offer,
    async (manifest, include) => {
      console.log(
        [
          '',
          'Your selection:',
          `  packages: ${manifest.packages.join(', ') || '(none)'}`,
          `  bundles:  ${manifest.bundles.join(', ') || '(none)'}`,
          `  covering ${include.length} path(s) at ${ref} (${sha.slice(0, 8)}).`,
          '',
        ].join('\n'),
      );
      return /^y(es)?$/i.test(await ask(`Write ${MANIFEST}? [y/N] `));
    },
  );
}

async function main() {
  const flags = parseFlags(process.argv.slice(2));
  const root = enterRepoRoot();

  const packages = names(flags.packages);
  const bundles = names(flags.bundles);
  const force = flags.force === true;

  if (flags.list) {
    const ref = required('ref', flags.ref);
    const sha = fetchBank(required('upstream', flags.upstream), ref);
    console.log(offerLines(bankOffer(sha), { ref, sha }).join('\n'));
    return;
  }

  if (!flags.upstream && !flags.ref && !packages.length && !bundles.length) {
    if (!process.stdin.isTTY || !process.stdout.isTTY)
      fail(
        `no selection given, and no terminal to open the picker on — pass it as arguments instead. ${USAGE}`,
      );
    return runPicker(root, force);
  }

  const options = {
    upstream: required('upstream', flags.upstream),
    ref: required('ref', flags.ref),
    packages,
    bundles,
    force,
  };

  const sha = fetchBank(options.upstream, options.ref);
  await authorManifest(root, options, sha, bankOffer(sha));
}

try {
  await main();
} catch (error) {
  if (!(error instanceof BankError)) throw error;
  console.error(`setup:wizard: ${error.message}`);
  process.exit(EXIT_ERROR);
}
