// See ../docs/adr/0001-test-infra-owned-by-infra-package.md

export interface InfraBindMount {
  /** Path relative to the monorepo root; the engine resolves it to absolute. */
  repoPath: string;
  target: string;
  mode?: 'ro' | 'rw';
}

export type InfraWait =
  | {
      kind: 'log';
      /** Log line (a `RegExp` source string) signalling readiness. */
      pattern: string;
      /** Times the line must appear (Postgres logs "ready" twice). Default 1. */
      times?: number;
    }
  | {
      kind: 'http';
      /** Unauthenticated container-internal path polled on `containerPort` until 2xx. */
      path: string;
    };

export interface InfraDescriptor {
  /** Stable infra name from the `acme.infra` vocabulary (e.g. `postgres`, `redis`). */
  name: string;
  /** Pinned image, matching the docker-compose service it stands in for. */
  image: string;
  /** Container-internal port to expose + map. */
  containerPort: number;
  /** Env vars set inside the container (e.g. Postgres credentials). */
  containerEnv?: Record<string, string>;
  /** Command replacing the image's default. */
  command?: string[];
  startupTimeoutMs?: number;
  /** How readiness is established for this image. */
  wait: InfraWait;
  bindMounts?: InfraBindMount[];
  /** Map the running container's host/port to the `process.env` keys it provides. */
  provides: (host: string, port: number) => Record<string, string>;
}
