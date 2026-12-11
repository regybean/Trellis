import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const WORKSPACE_FILE = 'pnpm-workspace.yaml';

export interface WorkspacePackage {
  /** The manifest's `name`, or `rel` when it declares none. */
  readonly name: string;
  /** The manifest's `name`, or `undefined` when it declares none. */
  readonly declaredName: string | undefined;
  /** Absolute path to the package directory. */
  readonly dir: string;
  /** Repo-relative package directory, POSIX-separated (`packages/shared/ui`). */
  readonly rel: string;
  /** Absolute path to the package's `package.json`. */
  readonly manifestPath: string;
  /** The parsed manifest, unnarrowed. */
  readonly manifest: Readonly<Record<string, unknown>>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const toPosix = (value: string) => value.split(path.sep).join('/');

/**
 * The workspace globs a `pnpm-workspace.yaml` declares.
 *
 * @throws when the file declares no `packages:` key or no globs under it.
 */
export function parseWorkspaceGlobs(
  raw: string,
  what: string = WORKSPACE_FILE,
): string[] {
  const lines = raw.split('\n');
  const start = lines.findIndex((line) => /^packages:\s*$/.test(line));
  if (start === -1) throw new Error(`${what} has no "packages:" key`);

  const globs: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\s*(#.*)?$/.test(line)) continue;
    const item = /^\s+-\s+(.+?)\s*$/.exec(line);
    if (!item?.[1]) break;
    globs.push(item[1].replace(/^["']|["']$/g, ''));
  }

  if (globs.length === 0) throw new Error(`${what} lists no workspace globs`);
  return globs;
}

const globDir = (glob: string) => glob.replace(/\/[^/]*\*.*$/, '');

const isExclusion = (glob: string) => glob.startsWith('!');

/**
 * Every directory that directly holds workspace packages, in
 * `pnpm-workspace.yaml` order, whether or not it exists on disk.
 */
export function workspaceDirs(root: string): string[] {
  const raw = readFileSync(path.join(root, WORKSPACE_FILE), 'utf8');
  return [
    ...new Set(
      parseWorkspaceGlobs(raw)
        .filter((glob) => !isExclusion(glob))
        .map(globDir),
    ),
  ];
}

/**
 * The package in `dir`, or `undefined` when `dir` holds no manifest.
 *
 * @throws when the manifest is not parseable JSON.
 */
export function readPackage(
  root: string,
  dir: string,
): WorkspacePackage | undefined {
  const absolute = path.resolve(root, dir);
  const manifestPath = path.join(absolute, 'package.json');

  let raw: string;
  try {
    raw = readFileSync(manifestPath, 'utf8');
  } catch {
    return undefined;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(
      `${manifestPath} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!isRecord(parsed)) {
    throw new Error(`${manifestPath} is not a JSON object`);
  }

  const declaredName =
    typeof parsed.name === 'string' && parsed.name !== ''
      ? parsed.name
      : undefined;
  const rel = toPosix(path.relative(root, absolute));

  return {
    name: declaredName ?? rel,
    declaredName,
    dir: absolute,
    rel,
    manifestPath,
    manifest: parsed,
  };
}

/** Every workspace package directly under `dir` (relative to `root`), sorted by name. */
export function workspacePackagesIn(
  root: string,
  dir: string,
): WorkspacePackage[] {
  const layerDir = path.join(root, dir);
  let entries: string[];
  try {
    entries = readdirSync(layerDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
  return entries
    .map((entry) => readPackage(root, path.join(layerDir, entry)))
    .filter((pkg): pkg is WorkspacePackage => pkg !== undefined)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Every workspace package in the repo, sorted by name. */
export function workspacePackages(root: string): WorkspacePackage[] {
  return workspaceDirs(root)
    .flatMap((dir) => workspacePackagesIn(root, dir))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Every workspace package under `apps/` — the set an app token may name. */
export function workspaceApps(root: string): WorkspacePackage[] {
  return workspacePackagesIn(root, 'apps');
}
