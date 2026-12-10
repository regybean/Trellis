export interface TelemetryConfig {
  serviceName: string;
  serviceVersion?: string;
  otlpEndpoint?: string;
  enabled?: boolean;
  debug?: boolean;
}

export function planTelemetry(config: TelemetryConfig) {
  if (config.enabled === false) return null;

  if (config.otlpEndpoint === undefined || config.otlpEndpoint === '') {
    throw new Error(
      '[Telemetry] enabled with no OTLP endpoint. Set OTEL_EXPORTER_OTLP_ENDPOINT to your collector, or set OTEL_TELEMETRY_ENABLED=false to run without telemetry.',
    );
  }

  return {
    serviceName: config.serviceName,
    serviceVersion: config.serviceVersion ?? '0.0.0',
    otlpEndpoint: config.otlpEndpoint,
    debug: config.debug ?? false,
  };
}
