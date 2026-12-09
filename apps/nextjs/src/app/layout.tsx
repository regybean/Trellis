import './styles.css';

import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';

import { BillingConfigProvider, BillingTRPCProvider } from '@acme/billing';
import {
  env as billingEnvValues,
  toBillingClientConfig,
} from '@acme/billing/env';
// @acme/env ADR 0001
import { localstripeMode } from '@acme/billing/server';
import { AppQueryClientProvider } from '@acme/hooks';
import { NotificationsProvider } from '@acme/notifications';
import { NextThemeProvider, ToastThemeClient, TooltipProvider } from '@acme/ui';

import { BetterAuthStatusProvider } from '../components/pages/layout/better-auth-status';
import { EditorialShell } from '../components/pages/layout/editorial-shell';
import { PersistedFeatureProviders } from '../components/pages/layout/persisted-feature-providers';
import { env } from '../env';
import { auth } from '../server/auth';

export const metadata: Metadata = {
  metadataBase: new URL(
    env.NODE_ENV === 'production'
      ? 'https://example.com'
      : 'http://localhost:3000',
  ),
  title: 'Acme - RAG Assistant',
  description:
    'Upload documents and chat with them using retrieval-augmented generation.',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: 'white' },
    { media: '(prefers-color-scheme: dark)', color: 'black' },
  ],
};

export default async function RootLayout(props: { children: React.ReactNode }) {
  const session = await auth.api.getSession({ headers: await headers() });
  const userId = session?.user.id ?? null;

  return (
    <html lang="en" suppressHydrationWarning>
      <body className="bg-background text-foreground h-screen overflow-hidden font-sans antialiased">
        <BetterAuthStatusProvider initialUserId={userId}>
          <NextThemeProvider
            attribute="class"
            defaultTheme="system"
            enableSystem
            disableTransitionOnChange
          >
            <BillingConfigProvider
              config={toBillingClientConfig(billingEnvValues)}
              localstripeMode={localstripeMode}
            >
              {/* ADR 0036 */}
              <AppQueryClientProvider>
                <BillingTRPCProvider>
                  <PersistedFeatureProviders scopeKey={userId ?? undefined}>
                    <NotificationsProvider>
                      <TooltipProvider>
                        <EditorialShell>
                          <ToastThemeClient />
                          {props.children}
                        </EditorialShell>
                      </TooltipProvider>
                    </NotificationsProvider>
                  </PersistedFeatureProviders>
                </BillingTRPCProvider>
              </AppQueryClientProvider>
            </BillingConfigProvider>
          </NextThemeProvider>
        </BetterAuthStatusProvider>
      </body>
    </html>
  );
}
