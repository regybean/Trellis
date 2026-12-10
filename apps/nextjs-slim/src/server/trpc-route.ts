import type { BaseContext, InjectedSession } from '@acme/trpc';
import type { TRPCFetchHandlerOptions } from '@acme/trpc/handler';
import {
  corsPreflightHeaders,
  createTRPCFetchHandler,
} from '@acme/trpc/handler';

import { entitlements } from './deps';

// See packages/platform/trpc/docs/adr/0003-handler-plumbing-here-resolver-in-the-app.md

// See apps/docs/adr/0001-slim-no-auth-apps.md
const LOCAL_SESSION: InjectedSession = {
  user: { id: 'local' },
};

export const resolveContext = (req: Request) => ({
  headers: req.headers,
  req,
  session: LOCAL_SESSION,
});

export const resolveContextWithEntitlements = (req: Request) => ({
  ...resolveContext(req),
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
