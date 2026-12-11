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

/** Typed on the context because tRPC's `inferRouterContext<AnyRouter>` is `any`. */
type RouterWithContext<TContext extends BaseContext> = AnyRouter & {
  _def: { _config: { $types: { ctx: TContext } } };
};

export interface TRPCFetchHandlerOptions<TContext extends BaseContext> {
  /** The tRPC endpoint path, e.g. `/api/trpc/chat`. */
  endpoint: string;
  /** The feature's aggregated app router. */
  router: RouterWithContext<TContext>;
  /** App-owned resolver that builds the request context. */
  resolver: (req: Request) => NoInfer<TContext> | Promise<NoInfer<TContext>>;
}

/**
 * Build the GET/POST fetch handler for a feature's tRPC mount, with
 * `logTRPCError` wired in.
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
