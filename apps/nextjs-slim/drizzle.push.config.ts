import type { Config } from 'drizzle-kit';

import base from './drizzle.config';

// See packages/shared/rag/docs/adr/0001-mastra-rag-and-memory.md
export default {
  ...base,
  tablesFilter: ['!mastra_*'],
  strict: false,
  verbose: false,
} satisfies Config;
