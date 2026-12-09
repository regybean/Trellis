'use client';

import type { ReactNode } from 'react';

import { AuthStatusProvider, resolvedAuthStatus } from '@acme/hooks';

import { authClient } from '~/lib/auth-client';

export function BetterAuthStatusProvider({
  initialUserId,
  children,
}: {
  initialUserId: string | null;
  children: ReactNode;
}) {
  const { data, isPending } = authClient.useSession();

  const status = isPending
    ? resolvedAuthStatus(initialUserId)
    : resolvedAuthStatus(data?.user.id ?? null);

  return <AuthStatusProvider status={status}>{children}</AuthStatusProvider>;
}
