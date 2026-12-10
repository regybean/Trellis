import { afterEach, describe, expect, it, vi } from 'vitest';

async function telemetryEnabled() {
  vi.resetModules();
  const { env } = await import('../../../env');
  return env.OTEL_TELEMETRY_ENABLED;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('OTEL_TELEMETRY_ENABLED', () => {
  it('is on when nothing sets it', async () => {
    expect(await telemetryEnabled()).toBe(true);
  });

  it('is off when the environment says the string "false"', async () => {
    vi.stubEnv('OTEL_TELEMETRY_ENABLED', 'false');

    expect(await telemetryEnabled()).toBe(false);
  });

  it('is on when the environment says the string "true"', async () => {
    vi.stubEnv('OTEL_TELEMETRY_ENABLED', 'true');

    expect(await telemetryEnabled()).toBe(true);
  });

  it('refuses a value that is neither, rather than guessing at it', async () => {
    vi.stubEnv('OTEL_TELEMETRY_ENABLED', 'yes');

    await expect(telemetryEnabled()).rejects.toThrow(/OTEL_TELEMETRY_ENABLED/);
  });

  it('falls back to the authored value when the variable is blank', async () => {
    vi.stubEnv('OTEL_TELEMETRY_ENABLED', '');

    expect(await telemetryEnabled()).toBe(true);
  });
});
