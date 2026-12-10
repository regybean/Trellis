import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

import type { InventoryEntry } from './render';
import type { Suite } from './suites';

const run = promisify(execFile);

export function vitestBin(root: string) {
  const require = createRequire(join(root, 'package.json'));
  const manifestPath = require.resolve('vitest/package.json');
  const manifest: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const bin =
    typeof manifest === 'object' &&
    manifest !== null &&
    'bin' in manifest &&
    typeof manifest.bin === 'object' &&
    manifest.bin !== null &&
    'vitest' in manifest.bin &&
    typeof manifest.bin.vitest === 'string'
      ? manifest.bin.vitest
      : undefined;
  if (bin === undefined) {
    throw new Error(`${manifestPath} declares no vitest bin`);
  }
  return join(dirname(manifestPath), bin);
}

export async function listSuite(
  suite: Suite,
  { bin, scratch }: { bin: string; scratch: string },
): Promise<{ entries: InventoryEntry[]; failure?: string }> {
  const out = join(
    scratch,
    `${suite.name.replaceAll('/', '_')}-${suite.config}.json`,
  );
  try {
    await run(
      process.execPath,
      [bin, 'list', '--config', suite.config, `--json=${out}`],
      {
        cwd: suite.dir,
        env: { ...process.env, VITEST_LIST_ONLY: '1' },
      },
    );
  } catch (error) {
    const { stdout = '', stderr = '' } = (error ?? {}) as {
      stdout?: string;
      stderr?: string;
    };
    return {
      entries: [],
      failure: `${stdout}${stderr}`.trim() || String(error),
    };
  }
  if (!existsSync(out)) {
    return { entries: [], failure: `vitest wrote no list to ${out}` };
  }
  const listed: unknown = JSON.parse(readFileSync(out, 'utf8'));
  if (!Array.isArray(listed)) {
    return { entries: [], failure: `vitest wrote no list of tests to ${out}` };
  }
  return {
    entries: listed.flatMap((entry: unknown) =>
      typeof entry === 'object' &&
      entry !== null &&
      'name' in entry &&
      typeof entry.name === 'string' &&
      'file' in entry &&
      typeof entry.file === 'string'
        ? [{ name: entry.name, file: entry.file }]
        : [],
    ),
  };
}

export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      const item = items[index];
      if (item === undefined) return;
      results[index] = await fn(item);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  return results;
}
