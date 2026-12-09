// See ../../../docs/adr/0001-localstripe-dev-billing.md

import { afterEach, beforeEach, vi } from 'vitest';

import type * as Subscriptions from '@acme/subscriptions';

import { cleanupTestData } from './utils/test-context';

vi.mock('server-only', () => ({}));

const CREDIT_LIMIT = 250;
const thirtyDaysOut = () => Math.floor(Date.now() / 1000) + 86_400 * 30;

vi.mock('@acme/subscriptions', async (importOriginal) => ({
  ...(await importOriginal<typeof Subscriptions>()),
  credits: {
    read: vi.fn().mockResolvedValue({
      remaining: 100,
      limit: CREDIT_LIMIT,
      resetAt: thirtyDaysOut(),
    }),
    consume: vi.fn(() => Promise.resolve()),
    reset: vi.fn().mockResolvedValue({
      tier: 'Basic',
      limit: CREDIT_LIMIT,
      resetAt: thirtyDaysOut(),
    }),
    maxOut: vi.fn().mockResolvedValue({
      tier: 'Basic',
      previousLimit: CREDIT_LIMIT,
      resetAt: thirtyDaysOut(),
    }),
    overrideExpiry: vi.fn().mockResolvedValue({
      tier: 'Basic',
      keyExisted: true,
      previousExpiryTimestamp: thirtyDaysOut(),
    }),
    status: vi.fn().mockResolvedValue({
      tier: 'Basic',
      remaining: 100,
      limit: CREDIT_LIMIT,
      resetAt: thirtyDaysOut(),
      keyExists: true,
    }),
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(cleanupTestData);
