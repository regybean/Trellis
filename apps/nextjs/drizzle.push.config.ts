import type { Config } from 'drizzle-kit';

import base from './drizzle.config';

// @acme/rag ADR 0001
export default {
  ...base,
  tablesFilter: ['!mastra_*'],
  strict: false,
  verbose: false,
} satisfies Config;
