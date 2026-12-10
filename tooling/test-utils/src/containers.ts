// See ../docs/adr/0001-test-infra-owned-by-infra-package.md
// See ../docs/adr/0003-the-engine-hands-back-a-handle.md

/* eslint-disable no-restricted-syntax */

import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { Readable } from 'node:stream';
import type { StartedTestContainer } from 'testcontainers';
import {
  GenericContainer,
  getContainerRuntimeClient,
  Wait,
} from 'testcontainers';

import type { InfraBindMount, InfraDescriptor } from './infra';

export function findRepoRoot(start: string): string {
  let dir = start;
  let parent = dirname(dir);
  while (parent !== dir) {
    if (existsSync(resolve(dir, 'pnpm-workspace.yaml'))) return dir;
    dir = parent;
    parent = dirname(dir);
  }
  return start;
}

export interface StartedInfra {
  descriptor: InfraDescriptor;
  container: StartedTestContainer;
  /** Resolved `process.env` values this infra contributes for test workers. */
  env: Record<string, string>;
}

/**
 * What one `startInfra` call started, and the only place that state lives.
 *
 * The caller holds it: the global-setup publishes `env` to test workers and
 * calls `stop` from its teardown. Two handles in one process are two
 * independent sets of containers.
 */
export interface InfraHandle {
  /** Monorepo root this call resolved repo-relative bind mounts against. */
  readonly repoRoot: string;
  /** The merged `process.env` contribution of every container started. */
  readonly env: Record<string, string>;
  /** Stop every container this handle started. A second call does nothing. */
  stop: () => Promise<void>;
}

/**
 * The `TESTCONTAINERS_RYUK_DISABLED` value a run should use.
 *
 * Ryuk (the testcontainers reaper) is off by default on every run. A rootless
 * podman machine — the macOS default — can't bind-mount the docker socket Ryuk
 * needs, so startup dies with "operation not supported" and every backend run
 * fails in global-setup. Cleanup doesn't depend on it: the handle's `stop()`
 * stops each container explicitly, and isolation comes from testcontainers'
 * random host ports + generated names. An explicit outer value wins, so CI can
 * opt back in.
 */
export function ryukDisabled(
  env: Readonly<Record<string, string | undefined>>,
): string {
  return env.TESTCONTAINERS_RYUK_DISABLED ?? 'true';
}

/** A descriptor's bind mount, resolved to an absolute source path. */
export interface ResolvedBindMount {
  source: string;
  target: string;
  mode: 'ro' | 'rw';
}

/**
 * A descriptor's readiness question with the engine's defaults applied — the
 * log pattern compiled and its repeat count settled, or the HTTP path and the
 * mapped port to poll it on.
 */
export type ResolvedWait =
  | { readonly kind: 'log'; readonly pattern: RegExp; readonly times: number }
  | { readonly kind: 'http'; readonly path: string; readonly port: number };

export interface ContainerPlan {
  readonly image: string;
  readonly exposedPorts: readonly number[];
  /** Env set inside the container; `{}` when the descriptor sets none. */
  readonly environment: Record<string, string>;
  readonly command?: readonly string[];
  readonly bindMounts: readonly ResolvedBindMount[];
  readonly wait: ResolvedWait;
  readonly startupTimeoutMs?: number;
}

const resolveWait = (descriptor: InfraDescriptor): ResolvedWait =>
  descriptor.wait.kind === 'log'
    ? {
        kind: 'log',
        pattern: new RegExp(descriptor.wait.pattern),
        times: descriptor.wait.times ?? 1,
      }
    : {
        kind: 'http',
        path: descriptor.wait.path,
        port: descriptor.containerPort,
      };

const resolveBindMount = (
  repoRoot: string,
  mount: InfraBindMount,
): ResolvedBindMount => ({
  source: resolve(repoRoot, mount.repoPath),
  target: mount.target,
  mode: mount.mode ?? 'ro',
});

export function containerPlan(
  repoRoot: string,
  descriptor: InfraDescriptor,
): ContainerPlan {
  return {
    image: descriptor.image,
    exposedPorts: [descriptor.containerPort],
    environment: descriptor.containerEnv ?? {},
    ...(descriptor.command?.length ? { command: descriptor.command } : {}),
    bindMounts: (descriptor.bindMounts ?? []).map((mount) =>
      resolveBindMount(repoRoot, mount),
    ),
    wait: resolveWait(descriptor),
    ...(descriptor.startupTimeoutMs !== undefined
      ? { startupTimeoutMs: descriptor.startupTimeoutMs }
      : {}),
  };
}

async function assertContainerRuntime(): Promise<void> {
  try {
    await getContainerRuntimeClient();
  } catch (cause) {
    throw new Error(
      'No container runtime is reachable, so backend tests cannot start their Postgres/Redis containers. ' +
        'Start the podman machine (`podman machine start`), or point DOCKER_HOST at a running engine, then re-run.',
      { cause },
    );
  }
}

const STARTUP_LOG_LINES = 200;

function captureStartupLogs() {
  const lines: string[] = [];
  let capturing = true;

  const push = (line: unknown) => {
    if (!capturing) return;
    lines.push(String(line).trimEnd());
    if (lines.length > STARTUP_LOG_LINES) lines.shift();
  };

  return {
    consume: (stream: Readable) => {
      stream.on('data', push);
      stream.on('err', push);
    },
    release: () => {
      capturing = false;
      lines.length = 0;
    },
    tail: () => lines.join('\n'),
  };
}

async function startOne(
  repoRoot: string,
  descriptor: InfraDescriptor,
): Promise<StartedInfra> {
  const plan = containerPlan(repoRoot, descriptor);

  let builder = new GenericContainer(plan.image).withExposedPorts(
    ...plan.exposedPorts,
  );
  if (Object.keys(plan.environment).length) {
    builder = builder.withEnvironment(plan.environment);
  }
  if (plan.command?.length) {
    builder = builder.withCommand([...plan.command]);
  }
  if (plan.bindMounts.length) {
    builder = builder.withBindMounts([...plan.bindMounts]);
  }
  builder = builder.withWaitStrategy(
    plan.wait.kind === 'log'
      ? Wait.forLogMessage(plan.wait.pattern, plan.wait.times)
      : Wait.forHttp(plan.wait.path, plan.wait.port),
  );
  if (plan.startupTimeoutMs !== undefined) {
    builder = builder.withStartupTimeout(plan.startupTimeoutMs);
  }

  const logs = captureStartupLogs();
  builder = builder.withLogConsumer(logs.consume);

  let container: StartedTestContainer;
  try {
    container = await builder.start();
  } catch (cause) {
    const tail = logs.tail();
    throw new Error(
      `${descriptor.name} testcontainer (${descriptor.image}) failed to start.\n` +
        (tail
          ? `Container output:\n${tail}`
          : 'The container produced no output.'),
      { cause },
    );
  }
  logs.release();

  const env = descriptor.provides(
    container.getHost(),
    container.getMappedPort(descriptor.containerPort),
  );
  console.log(`   🐳 ${descriptor.name} testcontainer ready:`, env);
  return { descriptor, container, env };
}

export async function startInfra(
  descriptors: InfraDescriptor[],
): Promise<InfraHandle> {
  process.env.TESTCONTAINERS_RYUK_DISABLED = ryukDisabled(process.env);

  const repoRoot = findRepoRoot(__dirname);

  if (descriptors.length > 0) await assertContainerRuntime();

  const started = await Promise.all(
    descriptors.map((descriptor) => startOne(repoRoot, descriptor)),
  );

  const env: Record<string, string> = {};
  for (const one of started) {
    Object.assign(env, one.env);
  }

  return {
    repoRoot,
    env,
    stop: async () => {
      const running = started.splice(0, started.length);
      await Promise.all(running.map((one) => one.container.stop()));
    },
  };
}

export function findPushApp(repoRoot: string): string {
  const apps = resolve(repoRoot, 'apps');
  const hasConfig = (name: string) =>
    existsSync(resolve(apps, name, 'drizzle.push.config.ts'));

  const candidates = existsSync(apps)
    ? readdirSync(apps, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && hasConfig(entry.name))
        .map((entry) => entry.name)
        .sort()
    : [];

  const [first] = candidates;
  if (!first)
    throw new Error(
      'pushDatabaseSchemas: no app under apps/* has a drizzle.push.config.ts — ' +
        'backend tests need one app aggregating the push-managed schemas.',
    );
  return resolve(apps, first);
}

// See ../docs/adr/0002-test-schema-provisioning-db-push.md
export async function pushDatabaseSchemas(
  targetSchema: string,
  repoRoot: string,
): Promise<void> {
  console.log(`📊 Pushing database schemas into "${targetSchema}"...`);
  console.log(`   DB target: ${process.env.DB_HOST}:${process.env.DB_PORT}`);

  await new Promise<void>((resolvePromise, reject) => {
    const child = spawn(
      'pnpm',
      [
        'exec',
        'drizzle-kit',
        'push',
        '--config',
        'drizzle.push.config.ts',
        '--force',
      ],
      {
        stdio: 'inherit',
        cwd: findPushApp(repoRoot),
        env: { ...process.env, NEXT_PUBLIC_WEBAPP: targetSchema },
      },
    );
    child.on('close', (code) => {
      if (code === 0) {
        resolvePromise();
      } else {
        reject(new Error(`drizzle-kit push failed with code ${code}`));
      }
    });
    child.on('error', reject);
  });

  console.log('✅ drizzle-kit push completed successfully');
}
