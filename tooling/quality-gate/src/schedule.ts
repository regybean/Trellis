import type { Stage, StageOutcome, StageResult } from './stages';

export type StageRunner = (stage: Stage) => Promise<StageOutcome>;

export async function runSchedule(
  stages: readonly Stage[],
  run: StageRunner,
  now: () => number = Date.now,
) {
  const results = new Map<string, StageResult>();
  const declared = new Map(stages.map((stage) => [stage.name, stage]));
  const scheduled = new Map<string, Promise<void>>();

  const schedule = (stage: Stage, chain: readonly string[]): Promise<void> => {
    const already = scheduled.get(stage.name);
    if (already !== undefined) return already;
    if (chain.includes(stage.name)) {
      throw new Error(
        `stage "${stage.name}" follows itself (${[...chain, stage.name].join(' → ')})`,
      );
    }

    const predecessors = (stage.after ?? []).map((name) => {
      const found = declared.get(name);
      if (found === undefined) {
        throw new Error(
          `stage "${stage.name}" follows "${name}", which no stage declares`,
        );
      }
      return schedule(found, [...chain, stage.name]);
    });

    const settled = Promise.all(predecessors).then(async () => {
      const start = now();
      const outcome = await run(stage);
      results.set(stage.name, {
        stage,
        code: outcome.code,
        output: outcome.output,
        ms: now() - start,
      });
    });

    scheduled.set(stage.name, settled);
    return settled;
  };

  await Promise.all(stages.map((stage) => schedule(stage, [])));

  return stages.flatMap((stage) => results.get(stage.name) ?? []);
}
