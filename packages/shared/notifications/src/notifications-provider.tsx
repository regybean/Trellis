'use client';

import type { ReactNode } from 'react';
import { useSubscription } from '@trpc/tanstack-react-query';

import type { AuthStatus } from '@acme/hooks';
import { useOptionalAuthStatus } from '@acme/hooks';
import { logger } from '@acme/logger';

import type { NotificationRenderers } from './dispatch';
import { dispatchNotification } from './dispatch';
import { NotificationsTRPCProvider, useTRPC } from './trpc/react';

// See packages/shared/notifications/docs/adr/0001-notifications-seam.md
export function NotificationsProvider({
  renderers,
  children,
}: {
  renderers?: NotificationRenderers;
  children: ReactNode;
}) {
  return (
    <NotificationsTRPCProvider>
      <NotificationTail renderers={renderers} />
      {children}
    </NotificationsTRPCProvider>
  );
}

export function shouldTailNotifications(authStatus: AuthStatus | null) {
  return authStatus === null || authStatus.isSignedIn;
}

function NotificationTail({
  renderers,
}: {
  renderers?: NotificationRenderers;
}) {
  const trpc = useTRPC();
  const authStatus = useOptionalAuthStatus();

  useSubscription({
    ...trpc.notifications.stream.subscriptionOptions({}),
    enabled: shouldTailNotifications(authStatus),
    onData: ({ data }) => dispatchNotification(data, renderers),
    onError: (error) =>
      logger.error({ err: error }, 'notifications.stream: reader error'),
  });

  return null;
}
