import type { UserWithRole } from 'better-auth/plugins/admin';
import type {
  Auth as BetterAuthInstance,
  BetterAuthPlugin,
} from 'better-auth/types';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
// `better-auth/minimal` rather than `better-auth`: the default entry bundles
// Kysely so that `database` can take a raw connection. We always pass an
// adapter, so that is dead weight in every app bundle.
import { betterAuth } from 'better-auth/minimal';
import { admin } from 'better-auth/plugins/admin';

import { createDb } from '@acme/db';

import { betterAuthEnv } from './env';
import { authTables } from './schemas/auth-schema';

export interface InitAuthOptions<
  TPlugins extends readonly BetterAuthPlugin[] = readonly [],
> {
  /**
   * Origin the auth routes are mounted on — `http://localhost:3000` in dev, the
   * deployed origin in production. App-owned: each app runs on its own port, so
   * this cannot be a slice-level constant. Better Auth builds callback URLs and
   * checks request origins against it.
   */
  baseUrl: string;
  /**
   * Additional origins allowed to submit auth requests (a separate frontend
   * host, a preview domain). `baseUrl` is always trusted.
   */
  trustedOrigins?: string[];
  /**
   * Better Auth plugins to *append* to the built-ins — an identity provider's
   * plugin being the case this exists for. The built-ins are not replaceable:
   * `admin()` always runs, because the shared schema already declares its
   * columns.
   *
   * Omitting this is the default and forces no import from a Better Auth
   * plugin path on the caller. What a plugin passed here contributes stays
   * visible in the returned instance's type, so calling one of its endpoints is
   * a compile-time fact rather than a runtime discovery.
   */
  plugins?: TPlugins;
  /**
   * Whether the credential (email + password) provider is registered. Defaults
   * to on, which is what both full apps mount.
   *
   * `false` registers no password routes — for a consumer whose users sign in
   * through a provider and which ships no password form. It sets Better Auth's
   * `enabled` flag rather than dropping the key, so the options object keeps its
   * shape and the inferred instance and session types do not move.
   */
  emailAndPassword?: boolean;
}

function authOptions<
  const TPlugins extends readonly BetterAuthPlugin[] = readonly [],
>(options: InitAuthOptions<TPlugins>) {
  const env = betterAuthEnv();

  return {
    database: drizzleAdapter(createDb(), {
      provider: 'pg',
      schema: authTables,
    }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL: options.baseUrl,
    trustedOrigins: options.trustedOrigins,
    emailAndPassword: {
      enabled: options.emailAndPassword ?? true,
    },
    session: {
      // See ../docs/adr/0001-self-hosted-better-auth.md
      cookieCache: { enabled: false },
    },
    plugins: [admin(), ...(options.plugins ?? [])],
  };
}

export function initAuth<
  const TPlugins extends readonly BetterAuthPlugin[] = readonly [],
>(
  options: InitAuthOptions<TPlugins>,
): BetterAuthInstance<ReturnType<typeof authOptions<TPlugins>>> {
  return betterAuth(authOptions(options));
}

/** The app's fully-inferred Better Auth instance. */
export type Auth = ReturnType<typeof initAuth>;

export type Session = Omit<Auth['$Infer']['Session'], 'user'> & {
  user: UserWithRole;
};
