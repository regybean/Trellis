import { definePlugin } from 'nitro';

import { initTelemetry } from '@acme/telemetry';

/**
 * The work runs at *module load*, not inside the plugin body: Nitro invokes
 * plugin functions synchronously and does not await them, so an async plugin
 * body could not block startup. Registering this file as a Nitro plugin is just
 * the hook that gets it imported during server bootstrap; the server's module
 * graph evaluation awaits this module's top-level await, preserving the same
 * fail-fast contract as Next's awaited `register()`.
 */
// See packages/platform/telemetry/docs/adr/0001-ambient-telemetry-no-context-object.md
initTelemetry('trellis-tanstack-start');

await import('@acme/models');

// @acme/rag ADR 0001
const { ensureVectorIndex } = await import('@acme/rag/server');
await ensureVectorIndex();

export default definePlugin(() => {
  // Bootstrap runs on import (above); nothing per-app-instance to do here.
});
