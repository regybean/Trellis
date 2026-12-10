import type { WorkspacePackage } from '@acme/workspace-graph';

import type { PackageIo } from '../../io';

export interface FixturePackage {
  readonly manifest?: Record<string, unknown>;
  readonly files?: Readonly<Record<string, string>>;
}

export interface FixtureIo extends PackageIo {
  readonly walks: number;
}

function withDirectories(paths: readonly string[]): string[] {
  const all = new Set(paths);
  for (const rel of paths) {
    const segments = rel.split('/').filter(Boolean);
    for (let depth = 1; depth < segments.length; depth += 1) {
      all.add(`${segments.slice(0, depth).join('/')}/`);
    }
  }
  return [...all].sort();
}

export function fixtureIo(
  packages: Readonly<Record<string, FixturePackage>>,
): FixtureIo {
  let walks = 0;

  const entries = Object.entries(packages).map(([rel, fixture]) => {
    const manifest = fixture.manifest ?? {};
    const declaredName =
      typeof manifest.name === 'string' && manifest.name !== ''
        ? manifest.name
        : undefined;
    const pkg: WorkspacePackage = {
      name: declaredName ?? rel,
      declaredName,
      dir: `/fixture/${rel}`,
      rel,
      manifestPath: `/fixture/${rel}/package.json`,
      manifest,
    };
    return { pkg, files: fixture.files ?? {} };
  });

  const byDir = new Map(entries.map(({ pkg, files }) => [pkg.dir, files]));

  return {
    get walks() {
      return walks;
    },
    packages() {
      walks += 1;
      return entries.map(({ pkg }) => pkg);
    },
    files(pkg) {
      return withDirectories(Object.keys(byDir.get(pkg.dir) ?? {}));
    },
    read(pkg, rel) {
      const text = byDir.get(pkg.dir)?.[rel];
      if (text === undefined) {
        throw new Error(`${pkg.name} has no file ${rel} in this fixture`);
      }
      return text;
    },
  };
}
