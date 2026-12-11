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
   * Origin the auth routes are mounted on. Better Auth builds callback URLs and
   * checks request origins against it.
   */
  baseUrl: string;
  /**
   * Additional origins allowed to submit auth requests. `baseUrl` is always
   * trusted.
   */
  trustedOrigins?: string[];
  /**
   * Better Auth plugins appended to the built-ins (`admin()` always runs).
   */
  plugins?: TPlugins;
  /**
   * Whether the email + password provider is registered. Defaults to `true`.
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
