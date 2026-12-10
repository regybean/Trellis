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
 * The closed profile set
 * ([ADR 0001](../docs/adr/0001-one-env-factory-per-slice.md) §2): `default`
 * *is* `development`; `staging` and `production` are overlays merged over it.
 *
 * **A deploy target must author its own overlay**, and a real boot that finds
 * one missing raises rather than resolving to the base
 * ([ADR 0003](../docs/adr/0003-a-deploy-target-authors-its-own-profile.md),
 * which amends the inheritance rule in
 * [ADR 0001](../docs/adr/0001-one-env-factory-per-slice.md)). Inheritance handed a deploy the
 * development base's localhost literals, passed every validation, and was wrong
 * on the first request.
 *
 * They stay optional at the type level because the rule is about a boot, not a
 * compile: an app selecting a subset of slices should fail on the slice it
 * actually mounts, naming the target, rather than on every slice in the graph.
 * An **empty** overlay is present and therefore satisfies the rule — that is the
 * deliberate signature for a slice whose every key is target-neutral.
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
 * `APP_ENV` profile layering for a `createEnv` call, via t3-env's public
 * `createFinalSchema` seam
 * ([ADR 0001](../docs/adr/0001-one-env-factory-per-slice.md)) — no fork, no
 * patch:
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
 *       // Both deploy targets must be authored. Unauthoring the host demands it
 *       // from the environment there; the port is target-neutral and stays.
 *       staging: { DB_HOST: undefined },
 *       production: { DB_HOST: undefined },
 *     }),
 *   runtimeEnv: { DB_HOST: readEnv('DB_HOST'), ... },
 * });
 * ```
 *
 * `shape` is passed rather than closed over so its type flows in from the
 * sibling `server`/`client`/`shared` dictionaries — that is what types the
 * profile literals and what makes the returned schema's output the slice's env
 * type. It also matters at runtime: on the client `createEnv` hands
 * `createFinalSchema` only the client + shared keys, so a server key's profile
 * value is simply not applied there (and reading that key throws, per t3-env's
 * access guard).
 *
 * **A key is env-overridable iff it appears in the call's `runtimeEnv`** — and
 * every key does ([ADR 0001](../docs/adr/0001-one-env-factory-per-slice.md)
 * §4). Profile values are attached to the schema, so a key left out of
 * `runtimeEnv` could never be reached by a same-named variable in the
 * environment.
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
 * `createFinalSchema` for a call whose shape is **all secrets** — no key carries
 * an authored value, so there is no profile to write:
 *
 * ```ts
 * createFinalSchema: secretsOnly(appEnv),
 * ```
 *
 * It is `withProfiles` over three empty profiles, which is the shape every
 * secrets-gate call reaches for (`@acme/auth`'s `BETTER_AUTH_SECRET`,
 * `@acme/models`' per-provider credential groups). Naming it says *why* the
 * profiles are empty — these keys are credentials by construction, not config
 * someone forgot to author — and keeps the emptiness from reading like an
 * oversight at each site. It still routes through `withProfiles`, so the
 * per-key relaxation on a run that cannot supply secrets
 * ([ADR 0001](../docs/adr/0001-one-env-factory-per-slice.md) §3) is identical;
 * `skipValidation` is still never passed.
 *
 * It supplies both deploy overlays itself rather than being exempted from the
 * authorship rule
 * ([ADR 0003](../docs/adr/0003-a-deploy-target-authors-its-own-profile.md)).
 * The helper's contract is already a complete statement about all three
 * targets — no key here carries an authored value on any of them — so writing
 * them out expresses that meaning rather than carving a hole in the rule.
 */
export function secretsOnly(appEnv: AppEnv) {
  return <TShape extends EnvShape>(shape: TShape) =>
    withProfiles(shape, appEnv, { default: {}, staging: {}, production: {} });
}
