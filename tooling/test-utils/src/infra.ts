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
      /**
       * Container-internal path polled until it answers 2xx, on the
       * descriptor's `containerPort`. Must be reachable *unauthenticated* — a
       * path that 401s is never ready.
       */
      path: string;
    };

export interface InfraDescriptor {
  /**
   * Stable infra name (e.g. `postgres`, `redis`). Matches the `acme.infra`
   * vocabulary. The engine gates the app db-migrate step on `postgres`.
   */
  name: string;
  /** Pinned image, matching the docker-compose service it stands in for. */
  image: string;
  /** Container-internal port to expose + map. */
  containerPort: number;
  /** Env vars set inside the container (e.g. Postgres credentials). */
  containerEnv?: Record<string, string>;
  /**
   * Command to run in the container, replacing the image's default. Absent for
   * an image that needs none.
   */
  command?: string[];
  startupTimeoutMs?: number;
  /** How readiness is established for this image. */
  wait: InfraWait;
  bindMounts?: InfraBindMount[];
  /**
   * Map the running container's host/port to the `process.env` keys this infra
   * populates for test workers. A plain function — the per-suite
   * global-setup imports the descriptor as a live object, so no serialisation
   * is involved.
   */
  provides: (host: string, port: number) => Record<string, string>;
}
