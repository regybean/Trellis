import { afterEach, describe, expect, it, vi } from 'vitest';

const APP = 'acme-web';

const AUTHORED_ENDPOINT = 'http://localhost:4318/v1/traces';

async function configFor(serviceName: string) {
  vi.resetModules();
  const { telemetryConfigFromEnv } = await import('../../../config');
  return telemetryConfigFromEnv(serviceName);
}

async function freshTelemetry() {
  vi.resetModules();
  return import('../../../index');
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('the config an app no longer assembles', () => {
  it('carries the service name it was given, unchanged', async () => {
    const config = await configFor(APP);

    expect(config.serviceName).toBe(APP);
  });

  it('reads the collector endpoint and the switch from the slice env', async () => {
    expect(await configFor(APP)).toMatchObject({
      otlpEndpoint: AUTHORED_ENDPOINT,
      enabled: true,
    });
  });

  it('follows the switch when the environment turns telemetry off', async () => {
    vi.stubEnv('OTEL_TELEMETRY_ENABLED', 'false');
    const config = await configFor(APP);

    expect(config.enabled).toBe(false);
  });

  it('takes the service version from the process the app was started in', async () => {
    vi.stubEnv('npm_package_version', '4.5.6');
    const config = await configFor(APP);

    expect(config.serviceVersion).toBe('4.5.6');
  });

  it('falls back to 0.0.0 when the runner set no package version', async () => {
    // Blank is the stubbable spelling of absent, and absent is the common case:
    // no package here carries a `version`, so most boots have nothing to read.
    vi.stubEnv('npm_package_version', '');
    const config = await configFor(APP);

    expect(config.serviceVersion).toBe('0.0.0');
  });

  it('leaves debug off anywhere but development', async () => {
    // `NODE_ENV` is `test` here, which is the point: debug tracks the runtime
    // mode rather than being a fifth thing a caller decides.
    const config = await configFor(APP);

    expect(config.debug).toBe(false);
  });
});

describe('initTelemetry — a service name and nothing else', () => {
  it('needs no endpoint, switch or version from its caller', async () => {
    vi.stubEnv('OTEL_TELEMETRY_ENABLED', 'false');
    const { initTelemetry } = await freshTelemetry();

    expect(() => initTelemetry(APP)).not.toThrow();
  });

  it('constructs nothing when the environment turns telemetry off', async () => {
    vi.stubEnv('OTEL_TELEMETRY_ENABLED', 'false');
    const { initTelemetry, initTelemetryWithConfig } = await freshTelemetry();

    initTelemetry(APP);

    // A latched SDK would send this to the already-initialized early return and
    // pass silently. It reaches the guard instead, so the disabled call left
    // the module untouched.
    expect(() => initTelemetryWithConfig({ serviceName: APP })).toThrow(
      /no OTLP endpoint/,
    );
  });
});
