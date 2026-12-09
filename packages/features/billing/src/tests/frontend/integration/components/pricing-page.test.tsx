import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { setupServer } from 'msw/node';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import '@testing-library/jest-dom';

import { PricingPage } from '../../../../components/pricing';
import { renderWithProviders, resetAuth, setAuth, trpcMsw } from '../../setup';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  vi.clearAllMocks();
  resetAuth();
});
afterAll(() => server.close());

const basicSubscription = () =>
  trpcMsw.account.getSubscriptionDetails.query(() => ({
    subscription: 'Basic',
    currentPeriodEnd: null,
    currentPeriodStart: null,
    cancelAtPeriodEnd: false,
    status: 'none' as const,
  }));

const standardSubscription = () =>
  trpcMsw.account.getSubscriptionDetails.query(() => ({
    subscription: 'Standard',
    currentPeriodEnd: Math.floor(Date.now() / 1000) + 86_400 * 30,
    currentPeriodStart: Math.floor(Date.now() / 1000) - 86_400 * 30,
    cancelAtPeriodEnd: false,
    status: 'active' as const,
  }));

const proSubscription = () =>
  trpcMsw.account.getSubscriptionDetails.query(() => ({
    subscription: 'Pro',
    currentPeriodEnd: Math.floor(Date.now() / 1000) + 86_400 * 30,
    currentPeriodStart: Math.floor(Date.now() / 1000) - 86_400 * 30,
    cancelAtPeriodEnd: false,
    status: 'active' as const,
  }));

describe('PricingPage', () => {
  beforeEach(() => {
    setAuth({ signedIn: false });
  });

  it('all buttons show sign-in variants when logged out (no subscription fetched)', () => {
    renderWithProviders(<PricingPage />);

    expect(
      screen.getByRole('button', { name: /login to start/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /choose standard/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /choose pro/i }),
    ).toBeInTheDocument();
  });

  it('disables the current plan button for a Standard subscriber', async () => {
    setAuth({ signedIn: true });
    server.use(standardSubscription());

    renderWithProviders(<PricingPage />);

    const currentPlanButton = await screen.findByRole('button', {
      name: /current plan/i,
    });
    expect(currentPlanButton).toBeDisabled();
  });

  it('prevents downgrade to Basic from a paid plan (button disabled)', async () => {
    setAuth({ signedIn: true });
    server.use(standardSubscription());

    renderWithProviders(<PricingPage />);

    const downgradeButton = await screen.findByRole('button', {
      name: /downgrade to basic/i,
    });
    expect(downgradeButton).toBeDisabled();
  });

  it('shows Upgrade to Pro button enabled when on Standard', async () => {
    setAuth({ signedIn: true });
    server.use(standardSubscription());

    renderWithProviders(<PricingPage />);

    const upgradeButton = await screen.findByRole('button', {
      name: /upgrade to pro/i,
    });
    expect(upgradeButton).toBeEnabled();
  });

  it('shows Downgrade to Standard button enabled when on Pro', async () => {
    setAuth({ signedIn: true });
    server.use(proSubscription());

    renderWithProviders(<PricingPage />);

    const downgradeButton = await screen.findByRole('button', {
      name: /downgrade to standard/i,
    });
    expect(downgradeButton).toBeEnabled();
  });

  it('shows processing state on clicked button after checkout mutation fires', async () => {
    setAuth({ signedIn: true });
    server.use(
      basicSubscription(),
      trpcMsw.account.createCheckoutSession.mutation(
        () =>
          new Promise<never>(() => {
            /* stays pending */
          }),
      ),
    );

    const user = userEvent.setup();
    renderWithProviders(<PricingPage />);

    const chooseStandard = await screen.findByRole('button', {
      name: /choose standard/i,
    });
    await user.click(chooseStandard);

    await waitFor(() => {
      expect(chooseStandard).toBeDisabled();
    });
    expect(chooseStandard).toHaveTextContent(/processing/i);
  });

  it('shows redirect toast after checkout succeeds and navigates', async () => {
    setAuth({ signedIn: true });
    server.use(
      basicSubscription(),
      trpcMsw.account.createCheckoutSession.mutation(() => ({
        checkoutTimestamp: Date.now(),
        customerId: 'cus_test',
        customerEmail: 'user@test.dev',
        isReturningCustomer: false,
        sessionId: 'sess_test',
        checkoutUrl: 'https://stripe.test/checkout/session',
      })),
    );

    const user = userEvent.setup();
    renderWithProviders(<PricingPage />);

    const chooseStandard = await screen.findByRole('button', {
      name: /choose standard/i,
    });
    await user.click(chooseStandard);

    expect(
      await screen.findByText(/redirecting to checkout/i),
    ).toBeInTheDocument();
  });

  it('shows redirect toast after dashboard session succeeds for existing subscriber', async () => {
    setAuth({ signedIn: true });
    server.use(
      standardSubscription(),
      trpcMsw.account.createDashboardSession.mutation(() => ({
        success: true,
        billingPortalUrl: 'https://stripe.test/billing-portal',
        message: 'ok',
      })),
    );

    const user = userEvent.setup();
    renderWithProviders(<PricingPage />);

    const upgradeButton = await screen.findByRole('button', {
      name: /upgrade to pro/i,
    });
    await user.click(upgradeButton);

    expect(
      await screen.findByText(/redirecting to stripe dashboard/i),
    ).toBeInTheDocument();
  });

  describe('dev-mode banner', () => {
    beforeEach(() => {
      setAuth({ signedIn: true });
    });

    it('links to the admin page when the app supplies the path', async () => {
      server.use(basicSubscription());

      renderWithProviders(<PricingPage adminPath="/admin" />, {
        localstripeMode: true,
      });

      expect(
        await screen.findByRole('link', { name: 'admin page' }),
      ).toHaveAttribute('href', '/admin');
    });

    it('renders no link when the app supplies no path', async () => {
      server.use(basicSubscription());

      renderWithProviders(<PricingPage />, { localstripeMode: true });

      expect(
        await screen.findByText(/checkout is unavailable/i),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('link', { name: 'admin page' }),
      ).not.toBeInTheDocument();
    });
  });
});
