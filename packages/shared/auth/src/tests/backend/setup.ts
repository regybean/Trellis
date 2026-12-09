import { afterEach, vi } from 'vitest';

import { cleanupTestData } from './utils/fixtures';

vi.mock('server-only', () => ({}));

afterEach(async () => {
  await cleanupTestData();
});
