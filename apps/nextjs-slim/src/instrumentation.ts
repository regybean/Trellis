export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { initTelemetry } = await import('@acme/telemetry');

    initTelemetry('trellis-nextjs-slim');

    await import('@acme/models');

    const { ensureVectorIndex } = await import('@acme/rag/server');
    await ensureVectorIndex();
  }
}
