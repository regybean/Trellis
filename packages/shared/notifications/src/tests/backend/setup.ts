import { afterEach, beforeEach, vi } from 'vitest';

import { flushTestDb } from '@acme/redis/testing';

vi.mock('server-only', () => ({}));

beforeEach(async () => {
  await flushTestDb();
});

afterEach(async () => {
  await flushTestDb();
});
