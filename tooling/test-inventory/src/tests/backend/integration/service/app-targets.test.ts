import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { beforeAll, describe, expect, it } from 'vitest';

import {
  closurePackages,
  repoRoot,
  workspaceApps,
} from '@acme/workspace-graph';

const run = promisify(execFile);

const root = repoRoot();
const CLI = join(root, 'tooling/test-inventory/src/cli.ts');

const SUBSET_EXCLUDES = ['@acme/auth', '@acme/billing', '@acme/subscriptions'];

function appPair() {
  const apps = workspaceApps(root)
    .map((app) => ({
      name: app.name,
      short: app.rel.slice('apps/'.length),
      closure: new Set(
        closurePackages(root, [app.name]).map((pkg) => pkg.name),
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const candidates = apps
    .filter((app) => SUBSET_EXCLUDES.every((pkg) => app.closure.has(pkg)))
    .flatMap((full) =>
      apps
        .filter((app) => SUBSET_EXCLUDES.every((pkg) => !app.closure.has(pkg)))
        .map((slim) => ({
          full,
          slim,
          packagesDiffering: [...full.closure, ...slim.closure].filter(
            (pkg) => full.closure.has(pkg) !== slim.closure.has(pkg),
          ).length,
        })),
    )
    .sort((a, b) => a.packagesDiffering - b.packagesDiffering);

  return candidates[0];
}

const pair = appPair();
const hasAppPair = pair !== undefined;
const NEEDS_APP_PAIR = `skipped: needs one app whose closure carries ${SUBSET_EXCLUDES.join(', ')} and one that carries none of them — this workspace has no such pair`;

function describeApps(name: string, suite: () => void) {
  describe.skipIf(!hasAppPair)(
    hasAppPair ? name : `${name} — ${NEEDS_APP_PAIR}`,
    suite,
  );
}

function childEnv() {
  return Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST')),
  );
}

async function collect(...targets: string[]) {
  const { stdout } = await run(
    process.execPath,
    ['--import', 'tsx', CLI, ...targets],
    {
      cwd: root,
      env: childEnv(),
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    },
  );
  return stdout;
}

function stable(inventory: string) {
  const out: string[] = [];
  let bullets: string[] = [];
  for (const line of inventory.split('\n')) {
    if (line.startsWith('- ')) {
      bullets.push(line);
      continue;
    }
    out.push(...bullets.sort(), line);
    bullets = [];
  }
  return [...out, ...bullets.sort()].join('\n');
}

function packages(inventory: string) {
  return inventory
    .split('\n')
    .filter((line) => line.startsWith('### '))
    .map((line) => line.slice(4).split(' (')[0]);
}

let full: string;
let slimShort: string;
let slimScoped: string;

beforeAll(async () => {
  if (!hasAppPair) return;

  [full, slimShort, slimScoped] = await Promise.all([
    collect(pair.full.name),
    collect(pair.slim.short),
    collect(pair.slim.name),
  ]);
}, 900_000);

describeApps('an app target expands to its whole workspace closure', () => {
  it('reaches past the app into the features it mounts', () => {
    expect(packages(slimShort)).toContain('@acme/chat');
  });

  it('reaches the tooling an app only needs to run its tests', () => {
    expect(packages(slimShort)).toContain('@acme/test-utils');
  });

  it('groups the closure under the layer headings, in dependency order', () => {
    const layers = slimShort
      .split('\n')
      .filter((line) => line.startsWith('## '))
      .map((line) => line.slice(3).split(' (')[0]);
    expect(layers).toEqual(['tooling', 'platform', 'shared', 'features']);
  });
});

describeApps('a short app name means the same app as the scoped one', () => {
  it('gives the same inventory either way', () => {
    expect(stable(slimShort)).toBe(stable(slimScoped));
  });
});

describeApps('the slim subset is visible in what its inventory omits', () => {
  it.each(SUBSET_EXCLUDES)('leaves %s out of the slim closure', (pkg) => {
    expect(packages(slimShort)).not.toContain(pkg);
  });

  it.each(SUBSET_EXCLUDES)('keeps %s in the full app closure', (pkg) => {
    expect(packages(full)).toContain(pkg);
  });

  it('is otherwise the same suite — the slim set is a subset, not a fork', () => {
    const extra = packages(slimShort).filter(
      (pkg) => !packages(full).includes(pkg),
    );
    expect(extra).toEqual([]);
  });
});
