export interface HydrateEnvInput {
  infraEnv: Readonly<Record<string, string | undefined>>;
  /**
   * `TEST_REDIS_DB` — the suite's dedicated Redis logical DB, when it has one.
   * Suites run in parallel against one Redis, so this is what keeps another
   * suite's `flushDb()` off our keys.
   */
  redisDb?: string;
}

/**
 * The `process.env` entries this suite's infra resolves to.
 *
 * Every key the infra contributes, generically — no per-key list — minus the
 * ones it left empty, since an empty value would overwrite a real default with
 * nothing. Then Redis, if both halves are present: `redis://host:port/2` is a
 * valid url, so the logical DB rides on the url rather than a separate key.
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
