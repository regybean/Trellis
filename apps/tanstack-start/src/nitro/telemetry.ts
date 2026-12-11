import { definePlugin } from 'nitro';

import { initTelemetry } from '@acme/telemetry';

/** Runs at module load: Nitro does not await plugin functions, so only top-level await blocks startup. */
// See packages/platform/telemetry/docs/adr/0001-ambient-telemetry-no-context-object.md
initTelemetry('trellis-tanstack-start');

await import('@acme/models');

// @acme/rag ADR 0001
const { ensureVectorIndex } = await import('@acme/rag/server');
await ensureVectorIndex();

export default definePlugin(() => {
  // Bootstrap runs on import (above); nothing per-app-instance to do here.
});
