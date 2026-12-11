export interface HydrateEnvInput {
  infraEnv: Readonly<Record<string, string | undefined>>;
  /** `TEST_REDIS_DB`: the suite's dedicated Redis logical DB, if any. */
  redisDb?: string;
}

/**
 * The `process.env` entries this suite's infra resolves to: every non-empty
 * infra key, with `redisDb` appended to the Redis url when both are present.
 */
export function hydrateEnv({ infraEnv, redisDb }: HydrateEnvInput) {
  const resolved: Record<string, string> = {};

  for (const [key, value] of Object.entries(infraEnv)) {
    if (value !== undefined && value !== '') {
      resolved[key] = value;
    }
  }

  if (resolved.REDIS_URL && redisDb) {
    resolved.REDIS_URL = `${resolved.REDIS_URL.replace(/\/+$/, '')}/${redisDb}`;
  }

  return resolved;
}
