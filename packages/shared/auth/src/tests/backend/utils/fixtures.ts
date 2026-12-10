import { like } from 'drizzle-orm';

import { createDb } from '@acme/db';

import { initAuth } from '../../../init-auth';
import { authUser, authVerification } from '../../../schemas/auth-schema';

export const TEST_EMAIL_DOMAIN = 'auth-suite.invalid';

export const BASE_URL = 'http://localhost:3000';

export const auth = initAuth({ baseUrl: BASE_URL });

export const db = createDb();

let counter = 0;

export function testEmail(label: string) {
  counter += 1;
  return `${label}-${counter}@${TEST_EMAIL_DOMAIN}`;
}

export const TEST_SECRET = 'correct-horse-battery';

export async function signUp(email: string) {
  const { user } = await auth.api.signUpEmail({
    body: { name: `Test ${email}`, email, password: TEST_SECRET },
  });
  return user;
}

export function toCookieHeader(headers: Headers) {
  const cookies = headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');
  return new Headers({ cookie: cookies });
}

export async function signInAndGetHeaders(email: string) {
  const { headers } = await auth.api.signInEmail({
    body: { email, password: TEST_SECRET },
    returnHeaders: true,
  });
  return toCookieHeader(headers);
}

export async function cleanupTestData() {
  await db
    .delete(authUser)
    .where(like(authUser.email, `%@${TEST_EMAIL_DOMAIN}`));
  await db
    .delete(authVerification)
    .where(like(authVerification.identifier, `%@${TEST_EMAIL_DOMAIN}`));
}
