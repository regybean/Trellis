import type { AnyRouter } from '@trpc/server';
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';

import type { BaseContext } from './index';
import { logTRPCError } from './error';

// See ../docs/adr/0003-handler-plumbing-here-resolver-in-the-app.md

export const corsPreflightHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Request-Method': '*',
  'Access-Control-Allow-Methods': 'OPTIONS, GET, POST',
  'Access-Control-Allow-Headers': '*',
};

/**
 * A feature's router, seen through the only thing this module needs from it:
 * the context its procedures read.
 *
 * Parameterised on the *context* rather than on the router, because
 * `inferRouterContext<TRouter extends AnyRouter>` is `any` — `AnyRouter` is
 * `Router<any, any>`, so a resolver typed against it would be checked against
 * nothing. Naming `$types.ctx` as the parameter recovers the feature's own
 * concrete context at every call site.
 */
type RouterWithContext<TContext extends BaseContext> = AnyRouter & {
  _def: { _config: { $types: { ctx: TContext } } };
};

export interface TRPCFetchHandlerOptions<TContext extends BaseContext> {
  /** The tRPC endpoint path, e.g. `/api/trpc/chat`. */
  endpoint: string;
  /** The feature's aggregated app router. */
  router: RouterWithContext<TContext>;
  /**
   * App-owned context resolver: build the request context (resolve a session,
   * inject a constant principal, hand over an entitlements provider). This is
   * the only per-app/per-framework piece — the auth seam stays in the app.
   */
  resolver: (req: Request) => NoInfer<TContext> | Promise<NoInfer<TContext>>;
}

/**
 * Build the fetch handler for a feature's tRPC mount. The same handler serves
 * both GET and POST (the latter for mutations, the former also carrying
 * `httpSubscriptionLink` SSE streams such as `chat.stream`). `logTRPCError` is
 * baked in so structured error logging can't be forgotten.
 */
export function createTRPCFetchHandler<TContext extends BaseContext>({
  endpoint,
  router,
  resolver,
}: TRPCFetchHandlerOptions<TContext>) {
  return (req: Request) =>
    fetchRequestHandler({
      endpoint,
      req,
      router,
      createContext: () => resolver(req),
      onError: logTRPCError,
    });
}
