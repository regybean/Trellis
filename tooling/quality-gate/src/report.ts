import type { StageResult } from './stages';

export function verdict(result: StageResult) {
  return result.code === 0 ? 'PASS' : 'FAIL';
}

export function failedStages(results: readonly StageResult[]) {
  return results
    .filter((result) => result.code !== 0)
    .map((result) => result.stage.name);
}

export function formatDuration(ms: number) {
  if (ms >= 60_000) {
    const seconds = Math.floor((ms % 60_000) / 1000);
    return `${Math.floor(ms / 60_000)}m${String(seconds).padStart(2, '0')}s`;
  }
  const hundredths = Math.floor((ms % 1000) / 10);
  return `${Math.floor(ms / 1000)}.${String(hundredths).padStart(2, '0')}s`;
}

export function slowestStage(results: readonly StageResult[]) {
  return results.reduce<StageResult | undefined>(
    (slowest, result) =>
      slowest === undefined || result.ms > slowest.ms ? result : slowest,
    undefined,
  );
}

export function turboCache(results: readonly StageResult[]) {
  let cached = 0;
  let total = 0;

  for (const result of results.filter(({ stage }) => stage.turbo === true)) {
    const lines = result.output
      .split('\n')
      .filter((line) => /cached,.*total/.test(line));
    const last = lines.at(-1);
    if (last === undefined) continue;
    cached += Number(/(\d+) cached/.exec(last)?.[1] ?? 0);
    total += Number(/(\d+) total/.exec(last)?.[1] ?? 0);
  }

  return total > 0 ? { cached, total } : undefined;
}

export function assembleLog(results: readonly StageResult[], startedAt: Date) {
  const header = `# quality-gate started ${startedAt.toISOString().replace(/\.\d+Z$/, 'Z')}\n`;

  return results.reduce(
    (log, result) =>
      `${log}\n━━━━━━━━ ${result.stage.name} ━━━━━━━━\n${result.output}`,
    header,
  );
}

interface SummaryContext {
  readonly elapsedMs: number;
  readonly logPath: string;
}

export function formatSummary(
  results: readonly StageResult[],
  { elapsedMs, logPath }: SummaryContext,
) {
  const lines = [
    '',
    '──────── quality-gate summary ────────',
    ...results.map(
      (result) =>
        `  ${verdict(result).padEnd(4)} ${result.stage.name.padEnd(16)} ${formatDuration(result.ms).padStart(8)}`,
    ),
  ];

  const cache = turboCache(results);
  if (cache !== undefined) {
    lines.push(
      `  cache:   ${cache.cached}/${cache.total} turbo tasks cached (${cache.total - cache.cached} ran)`,
    );
  }

  const slowest = slowestStage(results);
  if (slowest !== undefined) {
    lines.push(
      `  slowest: ${slowest.stage.name} (${formatDuration(slowest.ms)}) — most stages run in parallel, so the column above`,
      "           does not sum to elapsed; only 'build' is serial-before the rest",
    );
  }

  const seconds = Math.floor(elapsedMs / 1000);
  lines.push(
    `  elapsed: ${Math.floor(seconds / 60)}m${String(seconds % 60).padStart(2, '0')}s`,
    `  full log: ${logPath}`,
    ...(failedStages(results).length > 0
      ? [
          `  ✗ quality-gate FAILED — grep the failing stage in ${logPath}`,
          "  (read-only gate: if it's a fixable lint/format issue, run 'pnpm tidy' then re-run)",
        ]
      : ['  ✓ quality-gate passed']),
  );

  return `${lines.join('\n')}\n`;
}
