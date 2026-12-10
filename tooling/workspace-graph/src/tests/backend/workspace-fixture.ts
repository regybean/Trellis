import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export interface WorkspaceFixture {
  readonly globs?: readonly string[];
  readonly packages: Readonly<
    Record<string, Record<string, unknown> | string | null>
  >;
  readonly files?: Readonly<Record<string, string>>;
  readonly workspaceFile?: string;
}

const roots: string[] = [];

export function createWorkspaceFixture({
  globs = ['apps/*', 'packages/shared/*'],
  packages,
  files = {},
  workspaceFile,
}: WorkspaceFixture): string {
  const root = mkdtempSync(path.join(tmpdir(), 'workspace-graph-'));
  roots.push(root);

  writeFileSync(
    path.join(root, 'pnpm-workspace.yaml'),
    workspaceFile ?? `packages:\n${globs.map((g) => `  - ${g}\n`).join('')}`,
  );

  for (const [dir, manifest] of Object.entries(packages)) {
    const absolute = path.join(root, dir);
    mkdirSync(absolute, { recursive: true });
    if (manifest !== null) {
      writeFileSync(
        path.join(absolute, 'package.json'),
        typeof manifest === 'string'
          ? manifest
          : `${JSON.stringify(manifest, null, 2)}\n`,
      );
    }
  }

  for (const [file, contents] of Object.entries(files)) {
    const absolute = path.join(root, file);
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, contents);
  }

  return root;
}

export function removeWorkspaceFixtures(): void {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
}
