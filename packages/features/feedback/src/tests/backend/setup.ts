import { afterEach, vi } from 'vitest';

import { cleanupTestData } from './utils/test-context';

vi.mock('server-only', () => ({}));

afterEach(async () => {
  try {
    await cleanupTestData();
  } catch {
    // Ignore cleanup errors (DB might not be connected in some scenarios).
  }
});
