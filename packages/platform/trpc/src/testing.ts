import type {
  BaseContext,
  InjectedSession,
  InjectedUser,
  Roles,
} from './index';

/** The session `createTestContext` stubs. */
export type TestContextOptions = Pick<BaseContext, 'session'>;

/** Identity and role a feature's own `createTestContext` wrapper exposes. */
export interface FeatureTestContextOptions {
  userId: string;
  role: Roles;
}

/** A stubbed `InjectedSession` for `user`. */
export function createMockSession(user: InjectedUser) {
  return { user } satisfies InjectedSession;
}

/**
 * Build a tRPC caller context for backend tests: the stubbed session plus the
 * feature's extension fields. Pass to `appRouter.createCaller(...)`.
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
