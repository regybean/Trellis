import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Stage } from './stages';
import { spawnStages } from './exec';
import { assembleLog, failedStages, formatSummary } from './report';
import { runSchedule } from './schedule';
import { QUALITY_GATE_STAGES } from './stages';

const LOG = 'logs/quality-gate.log';
const STAGE_DIR = '.cache/quality-gate.d';

interface GateContext {
  readonly root: string;
  readonly stages?: readonly Stage[];
  readonly out?: { write: (chunk: string) => void };
}

export async function runQualityGate({
  root,
  stages = QUALITY_GATE_STAGES,
  out = process.stdout,
}: GateContext) {
  const startedAt = new Date();
  const stageDir = join(root, STAGE_DIR);
  mkdirSync(stageDir, { recursive: true });
  mkdirSync(join(root, 'logs'), { recursive: true });
  for (const file of readdirSync(stageDir)) {
    rmSync(join(stageDir, file), { force: true });
  }

  const results = await runSchedule(stages, spawnStages({ root, stageDir }));

  writeFileSync(join(root, LOG), assembleLog(results, startedAt));
  out.write(
    formatSummary(results, {
      elapsedMs: Date.now() - startedAt.getTime(),
      logPath: LOG,
    }),
  );

  return failedStages(results).length > 0 ? 1 : 0;
}
