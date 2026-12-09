const appEnv = process.env.APP_ENV ?? 'development';
if (appEnv !== 'development') {
  console.error(
    `promote:admin refuses to run with APP_ENV=${appEnv}. It is a local dev convenience; grant roles through /admin on a real deployment.`,
  );
  process.exit(1);
}

const email = process.argv[2];
if (!email) {
  console.error('Usage: pnpm promote:admin <email>');
  process.exit(1);
}

const { eq } = await import('drizzle-orm');
const { createDb } = await import('@acme/db');
const { authUser } = await import('../src/schemas/auth-schema');

const db = createDb();

const [promoted] = await db
  .update(authUser)
  .set({ role: 'admin' })
  .where(eq(authUser.email, email))
  .returning({ email: authUser.email, role: authUser.role });

if (!promoted) {
  console.error(
    `No user with email ${email}. Sign up in the app first, then run this again.`,
  );
  process.exit(1);
}

console.log(`${promoted.email} is now ${promoted.role}.`);
process.exit(0);
