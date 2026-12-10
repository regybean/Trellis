export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { initTelemetry } = await import('@acme/telemetry');

    initTelemetry('trellis-nextjs');

    await import('@acme/models');

    // @acme/rag ADR 0001
    const { ensureVectorIndex } = await import('@acme/rag/server');
    await ensureVectorIndex();
  }
}
