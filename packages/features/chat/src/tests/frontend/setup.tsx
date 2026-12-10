import 'fake-indexeddb/auto';

import type { RenderOptions } from '@testing-library/react';
import type { RequestHandler } from 'msw';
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
// jsdom gaps the Radix primitives rely on (ResizeObserver, pointer capture).
import '@acme/test-utils/jsdom';

// jsdom ships no IndexedDB; `fake-indexeddb/auto` installs an in-memory one so
// the query persister can be exercised. A fresh factory per test keeps
// persisted caches from leaking across cases.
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
  links: [mswHttpLink({ url: 'http://localhost:3000/api/trpc/chat' })],
  transformer: { input: superjson, output: superjson },
});

export const emptySourceHandlers = (): RequestHandler[] => [
  trpcMsw.chat.dataSources.list.query(() => []),
  trpcMsw.chat.dataSources.documentCounts.query(() => []),
  trpcMsw.chat.dataSources.records.query(() => []),
];

// jsdom doesn't implement matchMedia; the sidebar rail reads it for its
// mobile default. Report desktop (matches:false) so tests render expanded.
globalThis.matchMedia = (query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addEventListener: () => {
    // no-op
  },
  removeEventListener: () => {
    // no-op
  },
  addListener: () => {
    // no-op
  },
  removeListener: () => {
    // no-op
  },
  dispatchEvent: () => false,
});
