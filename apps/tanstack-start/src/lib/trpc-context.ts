import { toPrincipal } from '@acme/auth/server';

import { auth } from '~/lib/auth-server';
import { entitlements } from '~/server/deps';

// @acme/auth ADR 0001
export async function resolveAuthContext(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });

  return {
    headers: req.headers,
    req,
    // @acme/env ADR 0001
    origin: new URL(req.url).origin,
    session: { user: toPrincipal(session) },
  };
}

export async function resolveAuthContextWithEntitlements(req: Request) {
  return { ...(await resolveAuthContext(req)), entitlements };
}
