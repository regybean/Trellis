import type { StandardSchemaV1 } from '@t3-oss/env-core';
import { merge } from 'ts-deepmerge';
import { z } from 'zod/v4';

import type { AppEnv } from './app-env';
import { shouldSkipEnvValidation } from './should-skip-env-validation';

type EnvShape = Record<string, z.ZodType>;

type ProfileValues<TShape extends EnvShape> = {
  [K in keyof TShape]?: z.input<TShape[K]> | undefined;
};

/**
 * Per-`APP_ENV` profile values: `default` is `development`; `staging` and
 * `production` overlay it. Booting a target with no overlay throws; an empty
 * overlay satisfies it.
 * See ../docs/adr/0003-a-deploy-target-authors-its-own-profile.md
 */
export interface Profiles<TShape extends EnvShape> {
  default: ProfileValues<TShape>;
  staging?: ProfileValues<TShape>;
  production?: ProfileValues<TShape>;
}

type ShapeOutput<TShape extends EnvShape> = {
  [K in keyof TShape]: z.output<TShape[K]>;
};

function resolveProfile(
  appEnv: AppEnv,
  profiles: Profiles<EnvShape>,
  relaxSecrets: boolean,
) {
  if (appEnv === 'development') return { ...profiles.default };
  const overlay = appEnv === 'staging' ? profiles.staging : profiles.production;
  if (overlay === undefined) {
    if (relaxSecrets) return { ...profiles.default };
    throw new Error(
      `Environment validation failed:\nNo \`${appEnv}\` profile is authored for this slice, so it would resolve to the development base. Author one — \`${appEnv}: {}\` is enough when nothing here differs on ${appEnv}, and setting a key to \`undefined\` demands it from the environment there instead.`,
    );
  }
  return merge.withOptions({ mergeArrays: false }, profiles.default, overlay);
}

function buildShape(
  shape: EnvShape,
  defaults: Map<string, unknown>,
  relaxSecrets: boolean,
) {
  const built = new Map<string, z.ZodType>();
  for (const [key, schema] of Object.entries(shape)) {
    const authored = defaults.get(key);
    if (authored !== undefined) built.set(key, schema.prefault(authored));
    else if (relaxSecrets) built.set(key, schema.optional());
    else built.set(key, schema);
  }
  return z.object(Object.fromEntries(built));
}

function parseWithShape<TOutput>(schema: z.ZodType, value: unknown) {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new Error(
      `Environment validation failed:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data as TOutput;
}

/**
 * `APP_ENV` profile layering for a `createEnv` call's `createFinalSchema`:
 *
 * ```ts
 * export const env = createEnv({
 *   server: {
 *     DB_HOST: z.string().nonempty(),
 *     DB_PORT: z.coerce.number().int().positive(),
 *     DB_PASSWORD: z.string().nonempty(), // no profile value -> secret
 *   },
 *   createFinalSchema: (shape) =>
 *     withProfiles(shape, appEnv, {
 *       default: { DB_HOST: 'localhost', DB_PORT: 5444 },
 *       staging: { DB_HOST: undefined },
 *       production: { DB_HOST: undefined },
 *     }),
 *   runtimeEnv: { DB_HOST: readEnv('DB_HOST'), ... },
 * });
 * ```
 *
 * A key is env-overridable only if it appears in `runtimeEnv`. On the client,
 * t3-env passes only client + shared keys, so server profile values are not applied.
 */
export function withProfiles<TShape extends EnvShape>(
  shape: TShape,
  appEnv: AppEnv,
  profiles: Profiles<TShape>,
): StandardSchemaV1<Record<string, unknown>, ShapeOutput<TShape>> {
  const relaxSecrets = shouldSkipEnvValidation();
  const schema = buildShape(
    shape,
    new Map(Object.entries(resolveProfile(appEnv, profiles, relaxSecrets))),
    relaxSecrets,
  );

  return {
    '~standard': {
      version: 1,
      vendor: 'acme-env',
      validate: (value) => ({
        value: parseWithShape<ShapeOutput<TShape>>(schema, value),
      }),
    },
  };
}

/**
 * `createFinalSchema` for an all-secrets shape: `withProfiles` over three empty
 * profiles.
 *
 * ```ts
 * createFinalSchema: secretsOnly(appEnv),
 * ```
 */
export function secretsOnly(appEnv: AppEnv) {
  return <TShape extends EnvShape>(shape: TShape) =>
    withProfiles(shape, appEnv, { default: {}, staging: {}, production: {} });
}
