import { z } from 'zod/v4';

import type { InjectedUser } from '@acme/trpc';
import type { UserManagementUser } from '@acme/ui';

// See ../docs/adr/0003-framework-agnostic-auth-seam.md

const withRole = z.object({ role: z.enum(['admin', 'user']) });

interface RoleBearingUser {
  id: string;
  role?: unknown;
}

export function readSessionRole(user: RoleBearingUser) {
  const parsed = withRole.safeParse(user);
  return parsed.success ? parsed.data.role : null;
}

interface ResolvedSession {
  user: RoleBearingUser & { email: string };
}

/**
 * Map a resolved Better Auth session onto the platform's neutral
 * `InjectedUser`, or `null` when there is no session.
 *
 * One argument, and no absent-user case to handle: Better Auth resolves
 * `{ session, user }` from a single database read, so the row the session points
 * at is always there.
 */
export function toPrincipal(
  session: ResolvedSession | null,
): InjectedUser | null {
  if (!session) return null;

  const { id, email } = session.user;

  return { id, role: readSessionRole(session.user) ?? undefined, email };
}

interface ManageableUser extends RoleBearingUser {
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
  createdAt: Date;
}

export function toAdminUser(user: ManageableUser): UserManagementUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    image: user.image ?? null,
    createdAt: user.createdAt,
    role: readSessionRole(user) ?? undefined,
  };
}
