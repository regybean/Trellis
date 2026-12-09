import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace-base';
import {
  ATTR_SERVICE_NAME,
  ATTR_SERVICE_VERSION,
} from '@opentelemetry/semantic-conventions';

import type { TelemetryConfig } from './plan';
import { telemetryConfigFromEnv } from './config';
import { planTelemetry } from './plan';

let sdk: NodeSDK | null = null;

/**
 * Initialize OpenTelemetry SDK with HTTP auto-instrumentation.
 *
 * Call this at the very start of your application, before any other imports.
 * In Next.js, use the instrumentation.ts file.
 *
 * @example
 * // an app's src/instrumentation.ts
 * export async function register() {
 *   if (process.env.NEXT_RUNTIME === 'nodejs') {
 *     const { initTelemetry } = await import('@acme/telemetry');
 *     initTelemetry('acme-web');
 *   }
 * }
 */
export function initTelemetry(serviceName: string) {
  initTelemetryWithConfig(telemetryConfigFromEnv(serviceName));
}

/**
 * Initialize the SDK from a configuration stated in full.
 */
export function initTelemetryWithConfig(config: TelemetryConfig) {
  if (sdk) {
    console.warn('[Telemetry] SDK already initialized, skipping...');
    return;
  }

  const plan = planTelemetry(config);

  if (!plan) {
    if (config.debug) {
      console.log('[Telemetry] disabled — no exporter, no span processor');
    }
    return;
  }

  if (plan.debug) {
    console.log(
      `[Telemetry] Initializing SDK for service: ${plan.serviceName}`,
    );
    console.log(`[Telemetry] OTLP endpoint: ${plan.otlpEndpoint}`);
  }

  const exporter = new OTLPTraceExporter({
    url: plan.otlpEndpoint,
  });

  const resource = resourceFromAttributes({
    [ATTR_SERVICE_NAME]: plan.serviceName,
    [ATTR_SERVICE_VERSION]: plan.serviceVersion,
  });

  sdk = new NodeSDK({
    resource,
    spanProcessors: [new BatchSpanProcessor(exporter)],
    instrumentations: [
      getNodeAutoInstrumentations({
        '@opentelemetry/instrumentation-fs': {
          enabled: false,
        },
        '@opentelemetry/instrumentation-net': {
          enabled: false,
        },
        '@opentelemetry/instrumentation-dns': {
          enabled: false,
        },
        '@opentelemetry/instrumentation-winston': {
          enabled: false,
        },
      }),
    ],
  });

  sdk.start();

  if (plan.debug) {
    console.log('[Telemetry] SDK started successfully');
  }

  const shutdown = () => {
    sdk
      ?.shutdown()
      .then(() => {
        if (plan.debug) {
          console.log('[Telemetry] SDK shut down successfully');
        }
      })
      .catch((error) => {
        console.error('[Telemetry] Error shutting down SDK:', error);
      });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

/**
 * Manually shutdown the telemetry SDK.
 * Useful for testing or graceful server shutdown.
 */
export async function shutdownTelemetry(): Promise<void> {
  if (sdk) {
    await sdk.shutdown();
    sdk = null;
  }
}

export { trace, context, SpanStatusCode } from '@opentelemetry/api';
export type { Span, Tracer, SpanOptions } from '@opentelemetry/api';

export { instrumentDrizzleClient } from '@kubiks/otel-drizzle';

export type { ChildSpanOptions } from './trpc';

export type { TelemetryConfig } from './plan';
