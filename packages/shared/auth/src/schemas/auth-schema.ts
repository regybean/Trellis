import { index, pgSchema } from 'drizzle-orm/pg-core';

// See ../../docs/adr/0002-auth-tables-in-a-dedicated-schema.md
export const authSchema = pgSchema('auth');

/**
 * `role`, `banned`, `banReason` and `banExpires` come from the admin plugin, not
 * Better Auth core. They are not optional extras: the plugin's session-create
 * hook reads `banned`/`banExpires` on every sign-in, so a missing column breaks
 * sign-in rather than just the ban feature.
 */
export const authUser = authSchema.table('user', (t) => ({
  id: t.text('id').primaryKey(),
  name: t.text('name').notNull(),
  email: t.text('email').notNull().unique(),
  emailVerified: t.boolean('email_verified').notNull().default(false),
  image: t.text('image'),
  createdAt: t
    .timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: t
    .timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  role: t.text('role'),
  banned: t.boolean('banned').default(false),
  banReason: t.text('ban_reason'),
  banExpires: t.timestamp('ban_expires', { withTimezone: true }),
}));

// See ../../docs/adr/0001-self-hosted-better-auth.md
export const authSession = authSchema.table('session', (t) => ({
  id: t.text('id').primaryKey(),
  expiresAt: t.timestamp('expires_at', { withTimezone: true }).notNull(),
  token: t.text('token').notNull().unique(),
  createdAt: t
    .timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: t
    .timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  ipAddress: t.text('ip_address'),
  userAgent: t.text('user_agent'),
  userId: t
    .text('user_id')
    .notNull()
    .references(() => authUser.id, { onDelete: 'cascade' }),
  impersonatedBy: t.text('impersonated_by'),
}));

export const authAccount = authSchema.table(
  'account',
  (t) => ({
    id: t.text('id').primaryKey(),
    accountId: t.text('account_id').notNull(),
    providerId: t.text('provider_id').notNull(),
    userId: t
      .text('user_id')
      .notNull()
      .references(() => authUser.id, { onDelete: 'cascade' }),
    accessToken: t.text('access_token'),
    refreshToken: t.text('refresh_token'),
    idToken: t.text('id_token'),
    accessTokenExpiresAt: t.timestamp('access_token_expires_at', {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: t.timestamp('refresh_token_expires_at', {
      withTimezone: true,
    }),
    scope: t.text('scope'),
    password: t.text('password'),
    createdAt: t
      .timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: t
      .timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  }),
  (t) => [index('account_user_id_idx').on(t.userId)],
);

export const authVerification = authSchema.table('verification', (t) => ({
  id: t.text('id').primaryKey(),
  identifier: t.text('identifier').notNull(),
  value: t.text('value').notNull(),
  expiresAt: t.timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: t
    .timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: t
    .timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
}));

/**
 * The adapter's model→table map. The *keys* are Better Auth's model names and
 * are part of its contract; the values are the exports above, prefixed so
 * `user`/`session`/`account` don't collide in a consumer's import scope.
 */
export const authTables = {
  user: authUser,
  session: authSession,
  account: authAccount,
  verification: authVerification,
};
