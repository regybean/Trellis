import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';

import type { WorkspacePackage } from '@acme/workspace-graph';
import {
  matchToken,
  workspaceApps,
  workspaceClosure,
  workspaceDirs,
  workspacePackagesIn,
} from '@acme/workspace-graph';

import type { TestLayer } from './layout';
import { configOf, TEST_LAYERS } from './layout';

const LAYER_ORDER = [
  'tooling',
  'packages/platform',
  'packages/shared',
  'packages/features',
  'apps',
];

export interface InventoryLayer {
  readonly label: string;
  readonly dir: string;
}

export interface InventoryPackage extends WorkspacePackage {
  readonly layer: string;
  readonly sides: readonly TestLayer[];
}

export interface Suite {
  readonly layer: string;
  readonly name: string;
  readonly dir: string;
  readonly side: TestLayer;
  readonly config: string;
}

export function inventoryLayers(root: string): InventoryLayer[] {
  const rank = (dir: string) => {
    const index = LAYER_ORDER.indexOf(dir);
    return index === -1 ? LAYER_ORDER.length : index;
  };
  return workspaceDirs(root)
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .map((dir) => ({ label: basename(dir), dir }));
}

export function findPackages(
  root: string,
  layers: readonly InventoryLayer[],
): InventoryPackage[] {
  return layers.flatMap(({ label, dir }) =>
    workspacePackagesIn(root, dir).map((pkg) => ({
      ...pkg,
      layer: label,
      sides: TEST_LAYERS.filter((side) =>
        existsSync(join(pkg.dir, configOf(side))),
      ),
    })),
  );
}

export function findSuites(
  packages: readonly InventoryPackage[],
  names?: ReadonlySet<string>,
): Suite[] {
  const suites = packages
    .filter((pkg) => names === undefined || names.has(pkg.name))
    .flatMap(({ layer, name, dir, sides }) =>
      sides.map((side) => ({ layer, name, dir, side, config: configOf(side) })),
    );
  return suites.sort(
    (a, b) => a.name.localeCompare(b.name) || a.side.localeCompare(b.side),
  );
}

export function expandTargets(
  root: string,
  tokens: readonly string[],
  packages: readonly InventoryPackage[],
): Set<string> {
  const apps = workspaceApps(root);
  const names = new Set<string>();
  const appTargets: string[] = [];

  for (const token of tokens) {
    const app = matchToken(token, apps);
    if (app) {
      appTargets.push(app.name);
      continue;
    }
    const pkg = matchToken(token, packages);
    if (!pkg) {
      throw new Error(`no workspace package or app is named "${token}"`);
    }
    names.add(pkg.name);
  }

  for (const project of workspaceClosure(root, appTargets)) {
    names.add(project.name);
  }
  return names;
}
