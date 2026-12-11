#!/usr/bin/env tsx
/**
 * Every read-only check the repo has, run in parallel. Never fixes; run
 * `pnpm tidy` first.
 *
 * Usage: `pnpm quality-gate` from the repo root.
 *
 * Exit codes: 0 every stage passed; 1 a stage failed (output in
 * `logs/quality-gate.log`).
 */
import { resolveRoot } from '@acme/workspace-graph';

import { runQualityGate } from '../gate';

runQualityGate({ root: resolveRoot(process.argv.slice(2)) }).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(`quality-gate: ${String(error)}\n`);
    process.exitCode = 1;
  },
);
