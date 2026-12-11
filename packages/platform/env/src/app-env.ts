import { z } from 'zod/v4';

/** `APP_ENV` values: the deploy target selecting a config profile; `development` is the base. */
export const APP_ENVS = ['development', 'staging', 'production'] as const;

export const appEnvSchema = z.enum(APP_ENVS);

export type AppEnv = (typeof APP_ENVS)[number];

/**
 * Resolve a raw `APP_ENV` into an `AppEnv`: unset/empty is `development`; an
 * unknown value throws.
 */
export function resolveAppEnv(raw: string | undefined) {
  if (raw === undefined || raw === '') return 'development' satisfies AppEnv;
  const result = appEnvSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(
      `APP_ENV is not a known deploy target:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}
