import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import type { WorkspacePackage } from '@acme/workspace-graph';
import { workspacePackages } from '@acme/workspace-graph';

export interface PackageIo {
  packages(): readonly WorkspacePackage[];
  files(pkg: WorkspacePackage): readonly string[];
  read(pkg: WorkspacePackage, rel: string): string;
}

export interface RepoIo {
  tracked(): readonly string[];
  read(rel: string): string;
  exists(rel: string): boolean;
  isSymlink(rel: string): boolean;
}

const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  '.turbo',
  '.cache',
  '.next',
  '.output',
  '.nitro',
  '.mastra',
  'coverage',
]);

const toPosix = (value: string) => value.split(path.sep).join('/');

function walk(dir: string, prefix = ''): string[] {
  let entries: { name: string; isDirectory: boolean }[];
  try {
    entries = readdirSync(dir, { withFileTypes: true }).map((entry) => ({
      name: entry.name,
      isDirectory: entry.isDirectory(),
    }));
  } catch {
    return [];
  }

  const files: string[] = [];
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory) {
      files.push(`${rel}/`, ...walk(path.join(dir, entry.name), rel));
    } else {
      files.push(rel);
    }
  }
  return files;
}

export function packageIo(root: string): PackageIo {
  let packages: readonly WorkspacePackage[] | undefined;
  const files = new Map<string, readonly string[]>();

  return {
    packages() {
      packages ??= workspacePackages(root);
      return packages;
    },
    files(pkg) {
      const cached = files.get(pkg.dir);
      if (cached) return cached;
      const walked = walk(pkg.dir);
      files.set(pkg.dir, walked);
      return walked;
    },
    read(pkg, rel) {
      return readFileSync(path.join(pkg.dir, rel), 'utf8');
    },
  };
}

export function repoIo(root: string): RepoIo {
  let tracked: readonly string[] | undefined;

  return {
    tracked() {
      tracked ??= execFileSync('git', ['ls-files', '-z'], {
        cwd: root,
        encoding: 'utf8',
      })
        .split('\0')
        .filter(Boolean)
        .map(toPosix);
      return tracked;
    },
    read(rel) {
      return readFileSync(path.join(root, rel), 'utf8');
    },
    exists(rel) {
      return existsSync(path.join(root, rel));
    },
    isSymlink(rel) {
      try {
        return lstatSync(path.join(root, rel)).isSymbolicLink();
      } catch {
        return false;
      }
    },
  };
}
