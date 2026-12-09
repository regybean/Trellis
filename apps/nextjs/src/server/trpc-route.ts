import type { BaseContext } from '@acme/trpc';
import type { TRPCFetchHandlerOptions } from '@acme/trpc/handler';
import { toPrincipal } from '@acme/auth/server';
import {
  corsPreflightHeaders,
  createTRPCFetchHandler,
} from '@acme/trpc/handler';

import { auth } from './auth';
import { entitlements } from './deps';

// @acme/auth ADR 0001
const resolveSession = async (req: Request) => ({
  user: toPrincipal(await auth.api.getSession({ headers: req.headers })),
});

export const resolveContext = async (req: Request) => ({
  headers: req.headers,
  req,
  origin: new URL(req.url).origin,
  session: await resolveSession(req),
});

export const resolveContextWithEntitlements = async (req: Request) => ({
  ...(await resolveContext(req)),
  entitlements,
});

const handleOptions = () =>
  new Response(null, { status: 204, headers: corsPreflightHeaders });

export function createTRPCRouteHandlers<TContext extends BaseContext>(
  opts: TRPCFetchHandlerOptions<TContext>,
) {
  const handler = createTRPCFetchHandler(opts);

  return { GET: handler, POST: handler, OPTIONS: handleOptions };
}
