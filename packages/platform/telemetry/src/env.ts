import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod/v4';

import { jsonEnv, readEnv, resolveAppEnv, withProfiles } from '@acme/env';

const appEnv = resolveAppEnv(process.env.APP_ENV);

export const env = createEnv({
  clientPrefix: 'NEXT_PUBLIC_',
  client: {},
  server: {
    OTEL_EXPORTER_OTLP_ENDPOINT: z.url(),
    OTEL_TELEMETRY_ENABLED: jsonEnv(z.boolean()),
  },
  createFinalSchema: (shape) =>
    withProfiles(shape, appEnv, {
      default: {
        OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318/v1/traces',
        OTEL_TELEMETRY_ENABLED: true,
      },
      staging: {
        OTEL_EXPORTER_OTLP_ENDPOINT: undefined,
        OTEL_TELEMETRY_ENABLED: false,
      },
      production: {
        OTEL_EXPORTER_OTLP_ENDPOINT: undefined,
        OTEL_TELEMETRY_ENABLED: false,
      },
    }),
  runtimeEnv: {
    OTEL_EXPORTER_OTLP_ENDPOINT: readEnv('OTEL_EXPORTER_OTLP_ENDPOINT'),
    OTEL_TELEMETRY_ENABLED: readEnv('OTEL_TELEMETRY_ENABLED'),
  },
  emptyStringAsUndefined: true,
});
