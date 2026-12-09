/**
 * tRPC test helpers — the ONE canonical source for a backend test context.
 */
import type {
  BaseContext,
  InjectedSession,
  InjectedUser,
  Roles,
} from './index';

/**
 * What `createTestContext` needs beyond the feature's extension: the session, in
 * exactly the shape the platform consumes it. The principal arrives whole rather
 * than as `userId` + `role`, so a feature whose procedures read a field beyond
 * identity (billing reads `email`) sets it here instead of this package
 * inventing one.
 */
export type TestContextOptions = Pick<BaseContext, 'session'>;

/**
 * The knobs a *feature's* own `createTestContext` wrapper exposes to its tests:
 * identity and role. The wrapper turns `userId`/`role` into the feature's own
 * `InjectedUser`, and adds whatever else its context names — see any
 * feature's `tests/backend/utils/test-context.ts`.
 */
export interface FeatureTestContextOptions {
  userId: string;
  role: Roles;
}

/**
 * A stubbed session in the neutral `InjectedSession` shape the platform
 * actually consumes (an auth provider is resolved in the app adapter, never
 * here) — just enough for `protectedProcedure` to narrow the principal and
 * `adminProcedure` to read its role.
 */
export function createMockSession(user: InjectedUser) {
  return { user } satisfies InjectedSession;
}

/**
 * Build a tRPC caller context for backend tests. Pass it straight to a
 * feature's `appRouter.createCaller(...)`. Stubs the session and merges in the
 * feature's context's extra fields; real DB/Redis come from the feature's own
 * `db`/`redis` clients (validated against the running containers — never
 * mocked). Telemetry is ambient — there is no span in a caller test, so the
 * ambient helpers noop, and nothing needs stubbing here.
 *
 * `TExtension` is whatever the feature's context adds on top of `BaseContext`:
 * its fields arrive alongside `session` and pass through untouched, so a test
 * builds its context exactly the way an app adapter builds a real one.
 */
export function createTestContext<TExtension extends object = object>(
  opts: TestContextOptions & TExtension,
): BaseContext & TExtension {
  return {
    headers: new Headers(),
    origin: 'http://localhost:3000',
    ...opts,
  };
}
