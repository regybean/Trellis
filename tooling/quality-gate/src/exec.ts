import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { StageRunner } from './schedule';
import { tolerated } from './stages';

interface RunnerContext {
  readonly root: string;
  readonly stageDir: string;
}

export function spawnStages({ root, stageDir }: RunnerContext): StageRunner {
  return (stage) =>
    new Promise((resolve, reject) => {
      const [command, ...args] = stage.command;
      if (command === undefined) {
        reject(new Error(`stage "${stage.name}" declares no command`));
        return;
      }

      const child = spawn(command, args, { cwd: root });
      let output = '';
      const capture = (chunk: Buffer) => {
        output += chunk.toString();
      };
      child.stdout.on('data', capture);
      child.stderr.on('data', capture);

      const settle = (code: number) => {
        const outcome = tolerated(stage, { code, output });
        writeFileSync(join(stageDir, `${stage.name}.log`), outcome.output);
        resolve(outcome);
      };

      child.on('error', (error) => {
        output += `${String(error)}\n`;
        settle(1);
      });
      child.on('close', (code) => settle(code ?? 1));
    });
}
