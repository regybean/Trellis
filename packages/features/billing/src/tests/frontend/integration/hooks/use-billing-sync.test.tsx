import { useQuery } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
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

import { useBillingSync } from '../../../../hooks/use-billing-sync';
import { useTRPC } from '../../../../trpc/react';
import { Providers, resetAuth, setAuth, trpcMsw } from '../../setup';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  vi.clearAllMocks();
  resetAuth();
});
afterAll(() => server.close());

beforeEach(() => {
  setAuth({ signedIn: true });
});

describe('useBillingSync', () => {
  it('invalidateSubscription triggers a refetch that surfaces fresh data', async () => {
    let remaining = 100;
    server.use(
      trpcMsw.account.getCreditUsage.query(() => ({
        remaining,
        limit: 100,
        resetAt: Math.floor(Date.now() / 1000) + 86_400,
        usagePercentage: 0,
      })),
    );

    const { result } = renderHook(
      () => {
        const trpc = useTRPC();
        const credit = useQuery(
          trpc.account.getCreditUsage.queryOptions(undefined, {
            enabled: true,
          }),
        );
        return { sync: useBillingSync(), credit };
      },
      { wrapper: Providers },
    );

    await waitFor(() =>
      expect(result.current.credit.data?.remaining).toBe(100),
    );

    remaining = 42;
    result.current.sync.invalidateSubscription();

    await waitFor(() => expect(result.current.credit.data?.remaining).toBe(42));
  });
});
