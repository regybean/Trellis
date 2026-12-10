// See ../../../../../docs/adr/0003-the-engine-hands-back-a-handle.md
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { startInfra } from '../../../../containers';

describe('startInfra with nothing to start', () => {
  it('hands back the repo root it resolved', async () => {
    const infra = await startInfra([]);

    expect(existsSync(resolve(infra.repoRoot, 'pnpm-workspace.yaml'))).toBe(
      true,
    );

    await infra.stop();
  });

  it('contributes no env when no infra was started', async () => {
    const infra = await startInfra([]);

    expect(infra.env).toEqual({});

    await infra.stop();
  });

  it('puts the reaper toggle where testcontainers will read it', async () => {
    const infra = await startInfra([]);

    expect(process.env.TESTCONTAINERS_RYUK_DISABLED).toBeDefined();

    await infra.stop();
  });

  it('is constructible twice in one process, with a handle each', async () => {
    const first = await startInfra([]);
    const second = await startInfra([]);

    expect(second).not.toBe(first);
    expect(second.env).not.toBe(first.env);
    expect(second.repoRoot).toBe(first.repoRoot);

    await first.stop();
    await second.stop();
  });

  it('stops without complaint, twice', async () => {
    const infra = await startInfra([]);

    await expect(infra.stop()).resolves.toBeUndefined();
    await expect(infra.stop()).resolves.toBeUndefined();
  });
});
