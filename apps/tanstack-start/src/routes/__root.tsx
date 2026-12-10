/// <reference types="vite/client" />
import type { QueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  Scripts,
} from '@tanstack/react-router';

import { BillingConfigProvider, BillingTRPCProvider } from '@acme/billing';
import {
  env as billingEnvValues,
  toBillingClientConfig,
} from '@acme/billing/env';
import { NotificationsProvider } from '@acme/notifications';
import { NextThemeProvider, ToastThemeClient, TooltipProvider } from '@acme/ui';

import { BetterAuthStatusProvider } from '../components/better-auth-status';
import { ConsoleShell } from '../components/console-shell';
import { PersistedFeatureProviders } from '../components/persisted-feature-providers';
import { getAuthState } from '../lib/auth';
import { getLocalstripeMode } from '../lib/stripe';
import appCss from '../styles.css?url';

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()(
  {
    // @acme/env ADR 0001
    beforeLoad: async () => {
      const [{ userId, role, user }, localstripeMode] = await Promise.all([
        getAuthState(),
        getLocalstripeMode(),
      ]);
      return { userId, role, user, localstripeMode };
    },
    head: () => ({
      meta: [
        { charSet: 'utf8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { title: 'Acme — RAG Console' },
      ],
      links: [{ rel: 'stylesheet', href: appCss }],
    }),
    component: RootComponent,
  },
);

function RootComponent() {
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  );
}

// @acme/auth ADR 0001
function RootDocument({ children }: { children: ReactNode }) {
  const { userId, role, user, localstripeMode } = Route.useRouteContext();

  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="bg-background text-foreground min-h-screen font-sans antialiased">
        <NextThemeProvider
          attribute="class"
          forcedTheme="dark"
          disableTransitionOnChange
        >
          <BetterAuthStatusProvider initialUserId={userId}>
            <BillingConfigProvider
              config={toBillingClientConfig(billingEnvValues)}
              localstripeMode={localstripeMode}
            >
              <BillingTRPCProvider>
                <PersistedFeatureProviders scopeKey={userId ?? undefined}>
                  <NotificationsProvider>
                    <TooltipProvider>
                      <ConsoleShell user={user} role={role}>
                        {children}
                      </ConsoleShell>
                      <ToastThemeClient />
                    </TooltipProvider>
                  </NotificationsProvider>
                </PersistedFeatureProviders>
              </BillingTRPCProvider>
            </BillingConfigProvider>
          </BetterAuthStatusProvider>
        </NextThemeProvider>
        <Scripts />
      </body>
    </html>
  );
}
