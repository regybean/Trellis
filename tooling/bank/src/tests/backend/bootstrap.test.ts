// See ../../../docs/adr/0001-the-bank-keeps-its-own-workspace-helpers.md
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  readJson,
  recordList,
  stringField,
  stringList,
  stringMap,
} from './json';

const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, '../../');
const repoRoot = resolve(here, '../../../../../');

const sources = [
  'bank-sync.mjs',
  'bank-contribute.mjs',
  'setup-wizard.mjs',
  'check-bank-paths.mjs',
  'check-bank-tokens.mjs',
  'lib/bank.mjs',
  'lib/bank-closure.mjs',
];

function specifiers(file: string) {
  const source = readFileSync(join(src, file), 'utf8');

  return [
    ...source.matchAll(/^import\s[^'"]*['"]([^'"]+)['"]/gm),
    ...source.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g),
    ...source.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g),
  ].flatMap((match) => match[1] ?? []);
}

describe('the bank depends on nothing that needs installing', () => {
  it.each(sources)(
    '%s imports only node builtins and its own siblings',
    (file) => {
      const offending = specifiers(file).filter(
        (specifier) =>
          !specifier.startsWith('node:') && !specifier.startsWith('./'),
      );

      expect(
        offending,
        `${file} imports ${offending.join(', ')} — a consumer runs this with bare node before any install, so there is nothing to resolve it against`,
      ).toEqual([]);
    },
  );

  it('imports at least one builtin and one sibling, so the rule is not vacuous', () => {
    const all = sources.flatMap(specifiers);

    expect(all.filter((s) => s.startsWith('node:')).length).toBeGreaterThan(0);
    expect(all.filter((s) => s.startsWith('./')).length).toBeGreaterThan(0);
  });
});

interface WorkspacePackage {
  name: string;
  dir: string;
  workspaceDependencies: string[];
}

const packages = new Map<string, WorkspacePackage>(
  execFileSync(
    'git',
    [
      'ls-files',
      '-z',
      '--cached',
      '--others',
      '--exclude-standard',
      '*/package.json',
    ],
    { cwd: repoRoot, encoding: 'utf8' },
  )
    .split('\0')
    .filter(Boolean)
    .flatMap((manifest): [string, WorkspacePackage][] => {
      const parsed = readJson(join(repoRoot, manifest));
      const name = stringField(parsed, 'name');
      if (name === undefined) return [];

      const workspaceDependencies = Object.entries({
        ...stringMap(parsed, 'dependencies'),
        ...stringMap(parsed, 'devDependencies'),
        ...stringMap(parsed, 'peerDependencies'),
      })
        .filter(([, range]) => range.startsWith('workspace:'))
        .map(([dependency]) => dependency);

      return [[name, { name, dir: dirname(manifest), workspaceDependencies }]];
    }),
);

const inventory = join(repoRoot, 'bank.paths.json');
const isBank = existsSync(inventory);
const NEEDS_INVENTORY =
  "skipped: needs bank.paths.json, the bank's own inventory, to derive the always-included bundles from — this repo is not a bank";

function describeBank(name: string, suite: () => void) {
  describe.skipIf(!isBank)(
    isBank ? name : `${name} — ${NEEDS_INVENTORY}`,
    suite,
  );
}

const bundles = () =>
  isBank ? recordList(readJson(inventory), 'bundles') : [];

const alwaysIncluded = bundles()
  .filter((bundle) => bundle.alwaysIncluded === true)
  .flatMap((bundle) => stringList(bundle, 'paths'));

const delivered = (dir: string) =>
  alwaysIncluded.some(
    (prefix) => dir === prefix || dir.startsWith(`${prefix}/`),
  );

describeBank('the required set is several bundles, read by flag', () => {
  const required = bundles().filter((bundle) => bundle.alwaysIncluded === true);

  it('is split across bundles, so reading the flag is not one name spelled out', () => {
    expect(required.length).toBeGreaterThan(1);
  });

  it.each(required.map((bundle) => stringField(bundle, 'name') ?? ''))(
    '%s says why its paths are required',
    (name) => {
      const bundle = required.find(
        (entry) => stringField(entry, 'name') === name,
      );

      expect(
        stringField(bundle ?? {}, 'description')?.length ?? 0,
        `bundle "${name}" is required and carries no argument for it — the flag says a consumer cannot decline these paths, and nothing else says why`,
      ).toBeGreaterThan(0);
    },
  );
});

const rootScripts = stringMap(
  readJson(join(repoRoot, 'package.json')),
  'scripts',
);

describeBank(
  'every delegated tooling command arrives with the always-included bundles',
  () => {
    const delegated = [
      ...new Set(
        Object.values(rootScripts).flatMap((command) => {
          const name = /--filter\s+(@[\w-]+\/[\w-]+)/.exec(command)?.[1];
          if (name !== undefined) return packages.get(name)?.dir ?? [];
          return /\bpnpm\s+-C\s+(\S+)/.exec(command)?.[1] ?? [];
        }),
      ),
    ]
      .sort()
      .filter((dir) => dir.startsWith('tooling/'));

    it('delegates at least the bank commands, so the rule has something to bind', () => {
      expect(delegated).toContain('tooling/bank');
    });

    it.each(delegated)('%s is covered by an always-included bundle', (dir) => {
      expect(
        delivered(dir),
        `root package.json delegates into ${dir}, but no always-included bundle path covers it — a consumer would sync a package.json calling a package it never received`,
      ).toBe(true);
    });
  },
);

describeBank(
  'a package an always-included bundle delivers arrives with what it declares',
  () => {
    const deliveredPackages = [...packages.values()]
      .filter((pkg) => delivered(pkg.dir))
      .sort((a, b) => a.dir.localeCompare(b.dir));

    it('delivers at least one package, so the rule has something to bind', () => {
      expect(deliveredPackages.map((pkg) => pkg.dir)).toContain('tooling/bank');
    });

    it.each(deliveredPackages)(
      '$dir declares only workspace packages the same bundles deliver',
      ({ name, dir, workspaceDependencies }) => {
        const seen = new Set([name]);
        const queue = [...workspaceDependencies];
        const missing: string[] = [];

        while (queue.length) {
          const dependency = queue.shift() ?? '';
          if (seen.has(dependency)) continue;
          seen.add(dependency);

          const resolved = packages.get(dependency);
          if (resolved === undefined || !delivered(resolved.dir)) {
            missing.push(dependency);
            continue;
          }
          queue.push(...resolved.workspaceDependencies);
        }

        expect(
          missing,
          `${dir} is delivered by an always-included bundle but declares workspace:* on ${missing.join(', ')}, which no always-included bundle delivers — a consumer whose selection reaches neither would fail pnpm install on an unresolvable dependency`,
        ).toEqual([]);
      },
    );
  },
);

const DANGLING_IS_THE_CONSUMERS_TO_DELETE = `
A root \`package.json\` script entry is exempt: it is one line the consumer
deletes, and the bank's dangling-entry table names each one. A script *body*
is not — there is no line to delete inside one, so derive the target instead.
See the dangling-entry section of \`docs/bank.md\`.
`.trim();

const IMPORTING = new Set([
  'ts',
  'tsx',
  'mts',
  'cts',
  'js',
  'jsx',
  'mjs',
  'cjs',
]);

const SOURCING = new Set(['sh', 'bash', 'zsh']);

function literalTail(raw: string) {
  const specifier = raw.replace(/^["']|["']$/g, '');
  if (specifier.includes('$(')) return undefined;
  if (!specifier.includes('$')) return specifier;
  const afterBrace = specifier.slice(specifier.lastIndexOf('}') + 1);
  const tail = afterBrace.replace(/^\$\w+/, '').replace(/^\//, '');
  return tail === '' ? undefined : tail;
}

describeBank(
  'a delivered file reaches only for what the always-included bundles deliver',
  () => {
    const files = execFileSync(
      'git',
      ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
      { cwd: repoRoot, encoding: 'utf8' },
    )
      .split('\0')
      .filter(Boolean)
      .filter((file) => delivered(file))
      .filter((file) => !lstatSync(join(repoRoot, file)).isSymbolicLink())
      .sort();

    const extensionOf = (file: string) =>
      file.split('.').pop()?.toLowerCase() ?? '';

    const imports = files.flatMap((file) => {
      const extension = extensionOf(file);
      if (!IMPORTING.has(extension) && !SOURCING.has(extension)) return [];
      const source = readFileSync(join(repoRoot, file), 'utf8');

      const specifiers = IMPORTING.has(extension)
        ? [
            ...source.matchAll(
              /^(?:import|export)\s[^'"\n]*\bfrom\s*['"]([^'"\n]+)['"]/gm,
            ),
            ...source.matchAll(/^import\s*['"]([^'"\n]+)['"]/gm),
            ...source.matchAll(/\bimport\(\s*['"]([^'"\n]+)['"]\s*\)/g),
            ...source.matchAll(/\brequire\(\s*['"]([^'"\n]+)['"]\s*\)/g),
          ]
            .flatMap((match) => match[1] ?? [])
            .filter((specifier) => specifier.startsWith('.'))
        : [...source.matchAll(/^\s*(?:source|\.)\s+(\S+)/gm)].flatMap(
            (match) => match[1] ?? [],
          );

      return specifiers.flatMap((specifier) => {
        const tail = literalTail(specifier);
        if (tail === undefined || tail.startsWith('/')) return [];
        const target = posix.normalize(posix.join(posix.dirname(file), tail));
        return [{ file, specifier, target }];
      });
    });

    const filtersIn = (text: string) => [
      ...[...text.matchAll(/--filter[= ]"?(@[\w-]+\/[\w-]+)/g)].flatMap(
        (match) => packages.get(match[1] ?? '')?.dir ?? [],
      ),
      ...[...text.matchAll(/\bpnpm\s+-C\s+([\w./-]+)/g)].flatMap(
        (match) => match[1] ?? [],
      ),
    ];

    const filters = files
      .filter((file) => file !== 'package.json' && extensionOf(file) !== 'md')
      .flatMap((file) =>
        filtersIn(readFileSync(join(repoRoot, file), 'utf8')).map((dir) => ({
          file,
          dir,
        })),
      );

    it('finds imports to judge, so the rule is not vacuous', () => {
      expect(imports.length).toBeGreaterThan(0);
      expect(imports.some(({ target }) => delivered(target))).toBe(true);
    });

    it('has something to withhold, so `delivered` is not constantly true', () => {
      const optional = bundles()
        .filter((bundle) => bundle.alwaysIncluded !== true)
        .flatMap((bundle) => stringList(bundle, 'paths'));

      expect(
        optional.filter((path) => !delivered(path)).length,
      ).toBeGreaterThan(0);
    });

    it('exempts a root manifest that really does name what the minimum lacks', () => {
      const dangling = filtersIn(Object.values(rootScripts).join('\n')).filter(
        (dir) => !delivered(dir),
      );

      expect(dangling.length).toBeGreaterThan(0);
    });

    it.each(imports)(
      '$file imports $specifier, and an always-included bundle delivers it',
      ({ file, specifier, target }) => {
        expect(
          delivered(target),
          `${file} imports ${specifier}, resolving to ${target}, which no always-included bundle delivers — a consumer whose selection stopped at the minimum would fail on the first line of ${file}`,
        ).toBe(true);
      },
    );

    it.each(filters)(
      '$file filters on $dir, and an always-included bundle delivers it',
      ({ file, dir }) => {
        expect(
          delivered(dir),
          `${file} runs a command filtered on ${dir}, which no always-included bundle delivers — and unlike a root package.json entry there is no line for a consumer to delete.\n\n${DANGLING_IS_THE_CONSUMERS_TO_DELETE}`,
        ).toBe(true);
      },
    );
  },
);
