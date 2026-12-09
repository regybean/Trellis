import { TRPCError } from '@trpc/server';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import { requireAdmin } from '@acme/trpc';
import { createMockSession } from '@acme/trpc/testing';

import {
  readSessionRole,
  toAdminUser,
  toPrincipal,
} from '../../../../principal';
import { authUser } from '../../../../schemas/auth-schema';
import {
  auth,
  db,
  signInAndGetHeaders,
  signUp,
  testEmail,
} from '../../utils/fixtures';

async function signedInAdmin() {
  const email = testEmail('principal-admin');
  const user = await signUp(email);
  await db
    .update(authUser)
    .set({ role: 'admin' })
    .where(eq(authUser.id, user.id));
  return signInAndGetHeaders(email);
}

async function signedInSession(label: string) {
  const email = testEmail(label);
  const created = await signUp(email);
  const headers = await signInAndGetHeaders(email);
  const session = await auth.api.getSession({ headers });

  if (!session) throw new Error(`no session resolved for ${email}`);

  return { email, created, headers, session };
}

describe('readSessionRole', () => {
  it('follows a promotion and a demotion on the resolved session', async () => {
    const adminHeaders = await signedInAdmin();
    const { created, headers } = await signedInSession('principal-member');

    const currentRole = async () => {
      const session = await auth.api.getSession({ headers });
      return session ? readSessionRole(session.user) : null;
    };

    expect(await currentRole()).toBe('user');

    await auth.api.setRole({
      body: { userId: created.id, role: 'admin' },
      headers: adminHeaders,
    });
    expect(await currentRole()).toBe('admin');

    await auth.api.setRole({
      body: { userId: created.id, role: 'user' },
      headers: adminHeaders,
    });
    expect(await currentRole()).toBe('user');
  });

  it('reads no role off a row whose column holds something unrecognised', async () => {
    const { created, headers } = await signedInSession('principal-bogus');
    await db
      .update(authUser)
      .set({ role: 'superuser' })
      .where(eq(authUser.id, created.id));

    const session = await auth.api.getSession({ headers });

    expect(session && readSessionRole(session.user)).toBeNull();
  });

  it('rejects a resolved session where a user row is expected', async () => {
    const { session } = await signedInSession('principal-shape');

    // @ts-expect-error — a session is not a user row.
    readSessionRole(session);

    expect(readSessionRole(session.user)).toBe('user');
  });
});

describe('toPrincipal', () => {
  it('carries the id, the role and the email the substrate gates on', async () => {
    const { email, created, session } = await signedInSession('principal-map');

    expect(toPrincipal(session)).toEqual({
      id: created.id,
      role: 'user',
      email,
    });
  });

  it('maps a signed-out caller to no principal', () => {
    expect(toPrincipal(null)).toBeNull();
  });
});

describe('toAdminUser', () => {
  it('shapes a listed user for the admin widget', async () => {
    const adminHeaders = await signedInAdmin();
    const { email, created } = await signedInSession('principal-listed');

    const { users } = await auth.api.listUsers({
      query: {
        searchField: 'email',
        searchOperator: 'contains',
        searchValue: email,
      },
      headers: adminHeaders,
    });
    const [listed] = users;

    expect(listed?.id).toBe(created.id);
    expect(listed && toAdminUser(listed)).toEqual({
      id: created.id,
      name: `Test ${email}`,
      email,
      emailVerified: false,
      image: null,
      createdAt: created.createdAt,
      role: 'user',
    });
  });

  it('reports a promoted user as admin', async () => {
    const adminHeaders = await signedInAdmin();
    const { email, created } = await signedInSession('principal-promoted');

    await auth.api.setRole({
      body: { userId: created.id, role: 'admin' },
      headers: adminHeaders,
    });

    const { users } = await auth.api.listUsers({
      query: {
        searchField: 'email',
        searchOperator: 'contains',
        searchValue: email,
      },
      headers: adminHeaders,
    });
    const [listed] = users;

    expect(listed && toAdminUser(listed).role).toBe('admin');
  });
});

function verdictFor(session: Parameters<typeof toPrincipal>[0]) {
  const user = toPrincipal(session);

  if (!user) throw new Error('expected a signed-in session');

  try {
    return requireAdmin(createMockSession(user)).id;
  } catch (error) {
    if (error instanceof TRPCError) return error.code;
    throw error;
  }
}

describe('the admin gate', () => {
  it('admits a promoted user and refuses them again once demoted', async () => {
    const adminHeaders = await signedInAdmin();
    const { created, headers } = await signedInSession('principal-gate');

    const currentSession = () => auth.api.getSession({ headers });
    const setRole = (role: 'admin' | 'user') =>
      auth.api.setRole({
        body: { userId: created.id, role },
        headers: adminHeaders,
      });

    expect(verdictFor(await currentSession())).toBe('UNAUTHORIZED');

    await setRole('admin');
    expect(verdictFor(await currentSession())).toBe(created.id);

    await setRole('user');
    expect(verdictFor(await currentSession())).toBe('UNAUTHORIZED');
  });

  it('refuses a caller whose role column holds something unrecognised', async () => {
    const { created, headers } = await signedInSession('principal-gate-bogus');
    await db
      .update(authUser)
      .set({ role: 'superuser' })
      .where(eq(authUser.id, created.id));

    expect(verdictFor(await auth.api.getSession({ headers }))).toBe(
      'UNAUTHORIZED',
    );
  });
});
