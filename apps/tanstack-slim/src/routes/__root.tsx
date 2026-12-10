/// <reference types="vite/client" />
import type { QueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  Scripts,
} from '@tanstack/react-router';

import { ChatTRPCProvider } from '@acme/chat';
import { IngestTRPCProvider } from '@acme/ingest';
import { NotificationsProvider } from '@acme/notifications';
import { NextThemeProvider, ToastThemeClient, TooltipProvider } from '@acme/ui';

import { ConsoleShell } from '../components/console-shell';
import appCss from '../styles.css?url';

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()(
  {
    head: () => ({
      meta: [
        { charSet: 'utf8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { title: 'Acme — RAG Console (slim)' },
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

// See packages/shared/hooks/docs/adr/0001-per-query-indexeddb-persister.md
function RootDocument({ children }: { children: ReactNode }) {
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
          <ChatTRPCProvider scopeKey="anon">
            <IngestTRPCProvider scopeKey="anon">
              <NotificationsProvider>
                <TooltipProvider>
                  <ConsoleShell>{children}</ConsoleShell>
                  <ToastThemeClient />
                </TooltipProvider>
              </NotificationsProvider>
            </IngestTRPCProvider>
          </ChatTRPCProvider>
        </NextThemeProvider>
        <Scripts />
      </body>
    </html>
  );
}
