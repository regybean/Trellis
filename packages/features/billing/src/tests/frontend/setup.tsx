import type { RenderOptions } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { render } from '@testing-library/react';
import { createTRPCMsw, httpLink as mswHttpLink } from 'msw-trpc';
import { ToastContainer } from 'react-toastify';
import superjson from 'superjson';
import { vi } from 'vitest';

import type { AuthStatus } from '@acme/hooks';
import {
  AppQueryClientProvider,
  AuthStatusProvider,
  loadingAuthStatus,
  resolvedAuthStatus,
} from '@acme/hooks';

import type { AppRouter } from '../../api/root';
import { BillingConfigProvider } from '../../config-context';
import { TRPCProvider } from '../../trpc/react';

import '@testing-library/jest-dom';
// jsdom gaps the Radix primitives rely on (ResizeObserver, pointer capture).
import '@acme/test-utils/jsdom';

const testBillingConfig = {
  STRIPE_STANDARD_PLAN_ID: 'price_standard_test',
  STRIPE_PRO_PLAN_ID: 'price_pro_test',
  STRIPE_PUBLISHABLE_KEY: 'pk_test_123',
  STRIPE_MANAGE_BILLING_URL: 'https://billing.example.test/manage',
};

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const SIGNED_OUT: AuthStatus = resolvedAuthStatus(null);

let authStatus: AuthStatus = SIGNED_OUT;

export const setAuth = (
  opts: { loaded?: boolean; signedIn?: boolean } = {},
) => {
  if (opts.loaded === false) {
    authStatus = loadingAuthStatus;
    return;
  }

  authStatus = resolvedAuthStatus(opts.signedIn ? 'user_1' : null);
};

export const resetAuth = () => {
  authStatus = SIGNED_OUT;
};

export const makeProviders =
  (opts?: { localstripeMode?: boolean }) =>
  ({ children }: { children: ReactNode }) => (
    <AuthStatusProvider status={authStatus}>
      <AppQueryClientProvider>
        <TRPCProvider>
          <BillingConfigProvider
            config={testBillingConfig}
            localstripeMode={opts?.localstripeMode ?? false}
          >
            {children}
            <ToastContainer />
          </BillingConfigProvider>
        </TRPCProvider>
      </AppQueryClientProvider>
    </AuthStatusProvider>
  );

export const Providers = makeProviders();

export const renderWithProviders = (
  ui: ReactElement,
  options?: Omit<RenderOptions, 'wrapper'> & { localstripeMode?: boolean },
) => {
  const { localstripeMode, ...renderOptions } = options ?? {};
  return render(ui, {
    wrapper: makeProviders({ localstripeMode }),
    ...renderOptions,
  });
};

export const trpcMsw = createTRPCMsw<AppRouter>({
  links: [mswHttpLink({ url: 'http://localhost:3000/api/trpc/billing' })],
  transformer: { input: superjson, output: superjson },
});
