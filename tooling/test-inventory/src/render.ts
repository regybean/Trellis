import { dirname, join, relative, sep } from 'node:path';

import { TESTS_DIR } from './layout';

export interface InventoryEntry {
  readonly name: string;
  readonly file: string;
}

export interface CollectedSuite {
  readonly layer: string;
  readonly name: string;
  readonly dir: string;
  readonly entries: readonly InventoryEntry[];
}

export interface Filters {
  readonly layer?: ReadonlySet<string>;
  readonly kind?: ReadonlySet<string>;
}

export interface RenderOptions {
  readonly layers: readonly string[];
  readonly filters?: Filters;
}

function segmentsOf(file: string, pkgDir: string) {
  const rel = relative(join(pkgDir, TESTS_DIR), file).replaceAll(sep, '/');
  if (rel.startsWith('../')) return null;
  return rel.split('/').slice(0, -1);
}

function groupOf(file: string, pkgDir: string) {
  const segments = segmentsOf(file, pkgDir);
  if (segments === null) {
    return relative(pkgDir, dirname(file)).replaceAll(sep, '/');
  }
  return segments.length === 0 ? '.' : segments.join('/');
}

export function matches(file: string, pkgDir: string, filters: Filters) {
  if (filters.layer === undefined && filters.kind === undefined) return true;
  const [layer, kind] = segmentsOf(file, pkgDir) ?? [];
  if (filters.layer !== undefined && (!layer || !filters.layer.has(layer))) {
    return false;
  }
  if (filters.kind !== undefined && (!kind || !filters.kind.has(kind))) {
    return false;
  }
  return true;
}

function count(n: number) {
  return `${n} test${n === 1 ? '' : 's'}`;
}

export function render(
  collected: readonly CollectedSuite[],
  { layers, filters = {} }: RenderOptions,
) {
  const kept = collected.map((suite) => ({
    ...suite,
    entries: suite.entries.filter((entry) =>
      matches(entry.file, suite.dir, filters),
    ),
  }));

  const lines = ['# Test inventory', ''];
  let total = 0;

  for (const label of layers) {
    const packages = new Map<string, Map<string, string[]>>();
    for (const suite of kept) {
      if (suite.layer !== label || suite.entries.length === 0) continue;
      const groups = packages.get(suite.name) ?? new Map<string, string[]>();
      for (const entry of suite.entries) {
        const group = groupOf(entry.file, suite.dir);
        groups.set(group, [...(groups.get(group) ?? []), entry.name]);
      }
      packages.set(suite.name, groups);
    }
    if (packages.size === 0) continue;

    const layerTotal = [...packages.values()]
      .flatMap((groups) => [...groups.values()])
      .reduce((sum, names) => sum + names.length, 0);
    lines.push(`## ${label} (${count(layerTotal)})`, '');
    total += layerTotal;

    for (const [name, groups] of [...packages].sort((a, b) =>
      a[0].localeCompare(b[0]),
    )) {
      const pkgTotal = [...groups.values()].reduce(
        (sum, names) => sum + names.length,
        0,
      );
      lines.push(`### ${name} (${count(pkgTotal)})`, '');
      for (const [group, names] of [...groups].sort((a, b) =>
        a[0].localeCompare(b[0]),
      )) {
        lines.push(`#### ${group} (${count(names.length)})`, '');
        for (const name of names) lines.push(`- ${name}`);
        lines.push('');
      }
    }
  }

  const packageCount = new Set(
    kept.filter((suite) => suite.entries.length > 0).map((suite) => suite.name),
  ).size;
  lines.push(
    '---',
    '',
    `**Total: ${count(total)} in ${packageCount} packages.**`,
    '',
  );
  return lines.join('\n');
}
