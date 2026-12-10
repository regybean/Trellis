import 'fake-indexeddb/auto';

import type { RenderOptions } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { render } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { createTRPCMsw, httpLink as mswHttpLink } from 'msw-trpc';
import superjson from 'superjson';
import { beforeEach } from 'vitest';

import { AppQueryClientProvider } from '@acme/hooks';

import type { AppRouter } from '../../api/root';
import { TRPCProvider } from '../../trpc/react';

import '@acme/test-utils/jsdom';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

export const Providers = ({
  children,
  scopeKey,
}: {
  children: ReactNode;
  scopeKey?: string;
}) => (
  <AppQueryClientProvider>
    <TRPCProvider scopeKey={scopeKey}>{children}</TRPCProvider>
  </AppQueryClientProvider>
);

export const renderWithProviders = (
  ui: ReactElement,
  options?: Omit<RenderOptions, 'wrapper'>,
) => render(ui, { wrapper: Providers, ...options });

export const trpcMsw = createTRPCMsw<AppRouter>({
  links: [mswHttpLink({ url: 'http://localhost:3000/api/trpc/feedback' })],
  transformer: { input: superjson, output: superjson },
});
