import { definePlugin } from 'nitro';

import { initTelemetry } from '@acme/telemetry';

// See packages/platform/telemetry/docs/adr/0001-ambient-telemetry-no-context-object.md
initTelemetry('trellis-tanstack-slim');

await import('@acme/models');

// See packages/shared/rag/docs/adr/0001-mastra-rag-and-memory.md
const { ensureVectorIndex } = await import('@acme/rag/server');
await ensureVectorIndex();

export default definePlugin(() => {
  // Bootstrap runs on import (above); nothing per-app-instance to do here.
});
