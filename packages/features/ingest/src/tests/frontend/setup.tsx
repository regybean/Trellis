import 'fake-indexeddb/auto';

import type { RenderOptions } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { render } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { createTRPCMsw, httpLink as mswHttpLink } from 'msw-trpc';
import { ToastContainer } from 'react-toastify';
import superjson from 'superjson';
import { beforeEach } from 'vitest';

import { AppQueryClientProvider } from '@acme/hooks';

import type { AppRouter } from '../../api/root';
import { TRPCProvider } from '../../trpc/react';

import '@testing-library/jest-dom';
import '@acme/test-utils/jsdom';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

export const Providers = ({ children }: { children: ReactNode }) => (
  <AppQueryClientProvider>
    <TRPCProvider>
      {children}
      <ToastContainer />
    </TRPCProvider>
  </AppQueryClientProvider>
);

export const ScopedProviders =
  (scopeKey: string) =>
  ({ children }: { children: ReactNode }) => (
    <AppQueryClientProvider>
      <TRPCProvider scopeKey={scopeKey}>
        {children}
        <ToastContainer />
      </TRPCProvider>
    </AppQueryClientProvider>
  );

export const renderWithProviders = (
  ui: ReactElement,
  options?: Omit<RenderOptions, 'wrapper'>,
) => render(ui, { wrapper: Providers, ...options });

export const trpcMsw = createTRPCMsw<AppRouter>({
  links: [mswHttpLink({ url: 'http://localhost:3000/api/trpc/ingest' })],
  transformer: { input: superjson, output: superjson },
});
