#!/usr/bin/env tsx
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';

import { repoRoot } from '@acme/workspace-graph';

import { listSuite, mapLimit, vitestBin } from './collect';
import { parseArguments, USAGE } from './flags';
import { render } from './render';
import {
  expandTargets,
  findPackages,
  findSuites,
  inventoryLayers,
} from './suites';

function refuse(reason: string) {
  process.stderr.write(`test-inventory: ${reason}\n\n${USAGE}\n`);
}

async function run(argv: readonly string[]) {
  const parsed = parseArguments(argv);
  if (!parsed.ok) {
    refuse(parsed.message);
    return 2;
  }
  const { targets, filters, out } = parsed.args;

  const root = repoRoot();
  const layers = inventoryLayers(root);
  const packages = findPackages(root, layers);

  let names: Set<string> | undefined;
  try {
    names =
      targets.length > 0 ? expandTargets(root, targets, packages) : undefined;
  } catch (error) {
    refuse(error instanceof Error ? error.message : String(error));
    return 2;
  }

  const suites = findSuites(packages, names);
  if (suites.length === 0) {
    process.stderr.write(
      names === undefined
        ? 'test-inventory: no vitest configs found in the workspace\n'
        : `test-inventory: nothing to collect — no package named by ${targets.join(', ')} has a vitest config\n`,
    );
    return 1;
  }

  const bin = vitestBin(root);
  const scratch = mkdtempSync(join(tmpdir(), 'test-inventory-'));
  process.stderr.write(`Collecting ${suites.length} suites (no tests run)…\n`);
  try {
    const listed = await mapLimit(
      suites,
      Math.max(1, Math.min(8, availableParallelism() - 1)),
      async (suite) => {
        const { entries, failure } = await listSuite(suite, { bin, scratch });
        process.stderr.write(
          failure === undefined
            ? `  ✓ ${suite.name} ${suite.side} (${entries.length})\n`
            : `  ✗ ${suite.name} ${suite.side}\n`,
        );
        return { ...suite, entries, failure };
      },
    );

    const failed = listed.filter((suite) => suite.failure !== undefined);
    if (failed.length > 0) {
      process.stderr.write(
        `\n✗ Collection failed for ${failed.length} suite(s):\n\n`,
      );
      for (const suite of failed) {
        process.stderr.write(
          `  • ${suite.name} (${suite.config})\n${suite.failure ?? ''}\n\n`,
        );
      }
      return 1;
    }

    const report = render(listed, {
      layers: layers.map((layer) => layer.label),
      filters,
    });
    if (out === undefined) {
      process.stdout.write(report);
    } else {
      writeFileSync(out, report);
      process.stderr.write(`Wrote ${out}\n`);
    }
    return 0;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

run(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(`${String(error)}\n`);
    process.exitCode = 1;
  },
);
