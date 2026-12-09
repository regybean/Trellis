import type { TelemetryConfig } from './plan';
import { env } from './env';

function serviceVersionFromProcess() {
  const version = process.env.npm_package_version;
  return version === undefined || version === '' ? '0.0.0' : version;
}

export function telemetryConfigFromEnv(serviceName: string) {
  return {
    serviceName,
    serviceVersion: serviceVersionFromProcess(),
    otlpEndpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
    enabled: env.OTEL_TELEMETRY_ENABLED,
    debug: process.env.NODE_ENV === 'development',
  } satisfies TelemetryConfig;
}
