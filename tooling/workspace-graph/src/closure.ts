import { execFileSync } from 'node:child_process';

import type { WorkspacePackage } from './workspace';
import { readPackage } from './workspace';

export interface WorkspaceProject {
  readonly name: string;
  /** Absolute path to the project directory. */
  readonly path: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The union of every named package's transitive workspace closure, dev
 * dependencies and tooling included. Names must be full package names.
 */
export function workspaceClosure(
  root: string,
  names: readonly string[],
): WorkspaceProject[] {
  if (names.length === 0) return [];
  const filters = names.flatMap((name) => ['--filter', `${name}...`]);
  const raw = execFileSync(
    'pnpm',
    [...filters, 'ls', '--only-projects', '--depth', '-1', '--json'],
    { cwd: root, encoding: 'utf8' },
  );
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error('pnpm ls --json did not return a list of projects');
  }
  return parsed.flatMap((entry) =>
    isRecord(entry) &&
    typeof entry.name === 'string' &&
    typeof entry.path === 'string'
      ? [{ name: entry.name, path: entry.path }]
      : [],
  );
}

/**
 * The sorted union of `packages`' `acme.infra` entries; non-string entries are
 * ignored.
 *
 * See ../docs/adr/0001-graph-derived-dev-infra.md
 */
export function declaredInfra(packages: readonly WorkspacePackage[]): string[] {
  const infra = new Set<string>();
  for (const pkg of packages) {
    const acme = pkg.manifest.acme;
    if (!isRecord(acme) || !Array.isArray(acme.infra)) continue;
    for (const entry of acme.infra) {
      if (typeof entry === 'string') infra.add(entry);
    }
  }
  return [...infra].sort();
}

/** Every package in the transitive closure of `names`, with its manifest. */
export function closurePackages(
  root: string,
  names: readonly string[],
): WorkspacePackage[] {
  return workspaceClosure(root, names)
    .map((project) => readPackage(root, project.path))
    .filter((pkg): pkg is WorkspacePackage => pkg !== undefined)
    .sort((a, b) => a.name.localeCompare(b.name));
}

// See ../docs/adr/0001-graph-derived-dev-infra.md
export function closureInfra(root: string, names: readonly string[]): string[] {
  return declaredInfra(closurePackages(root, names));
}
