import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod/v4';

import { readEnv, resolveAppEnv, webappSchema, withProfiles } from '@acme/env';

const appEnv = resolveAppEnv(process.env.APP_ENV);

export function ingestEnv() {
  return createEnv({
    clientPrefix: 'NEXT_PUBLIC_',
    client: {},
    shared: {
      NODE_ENV: z.enum(['development', 'production', 'test']),
      NEXT_PUBLIC_WEBAPP: webappSchema,
    },
    server: {
      AWS_REGION: z.string().nonempty(),
      S3_ENDPOINT: z.string(),
      S3_UPLOAD_BUCKET: z.string().nonempty(),
      INGEST_PROGRESS_TTL_SECONDS: z.coerce.number().int().positive(),
      INGEST_PROGRESS_POLL_MIN_MS: z.coerce.number().int().positive(),
      INGEST_PROGRESS_POLL_MAX_MS: z.coerce.number().int().positive(),
      INGEST_CONCURRENCY: z.coerce.number().int().positive(),
      QUEUE_REMOVE_ON_COMPLETE: z.coerce.number().int().nonnegative(),
      QUEUE_REMOVE_ON_FAIL: z.coerce.number().int().nonnegative(),
      AWS_ACCESS_KEY_ID: z.string().nonempty(),
      AWS_SECRET_ACCESS_KEY: z.string().nonempty(),
    },
    createFinalSchema: (shape) =>
      withProfiles(shape, appEnv, {
        default: {
          NODE_ENV: 'development',
          AWS_REGION: 'eu-west-2',
          S3_ENDPOINT: 'http://localhost:4566',
          S3_UPLOAD_BUCKET: 'upload-temp-bucket',
          INGEST_PROGRESS_TTL_SECONDS: 3600,
          INGEST_PROGRESS_POLL_MIN_MS: 100,
          INGEST_PROGRESS_POLL_MAX_MS: 1000,
          INGEST_CONCURRENCY: 4,
          QUEUE_REMOVE_ON_COMPLETE: 1000,
          QUEUE_REMOVE_ON_FAIL: 1000,
          // LocalStack authenticates any credential pair; these are the dummy
          // values it expects, not a secret.
          AWS_ACCESS_KEY_ID: 'test',
          AWS_SECRET_ACCESS_KEY: 'test',
        },
        staging: {
          S3_ENDPOINT: '',
          AWS_ACCESS_KEY_ID: undefined,
          AWS_SECRET_ACCESS_KEY: undefined,
        },
        production: {
          S3_ENDPOINT: '',
          AWS_ACCESS_KEY_ID: undefined,
          AWS_SECRET_ACCESS_KEY: undefined,
        },
      }),
    runtimeEnv: {
      NODE_ENV: process.env.NODE_ENV,
      NEXT_PUBLIC_WEBAPP: process.env.NEXT_PUBLIC_WEBAPP,
      AWS_REGION: readEnv('AWS_REGION'),
      S3_ENDPOINT: readEnv('S3_ENDPOINT'),
      S3_UPLOAD_BUCKET: readEnv('S3_UPLOAD_BUCKET'),
      INGEST_PROGRESS_TTL_SECONDS: readEnv('INGEST_PROGRESS_TTL_SECONDS'),
      INGEST_PROGRESS_POLL_MIN_MS: readEnv('INGEST_PROGRESS_POLL_MIN_MS'),
      INGEST_PROGRESS_POLL_MAX_MS: readEnv('INGEST_PROGRESS_POLL_MAX_MS'),
      INGEST_CONCURRENCY: readEnv('INGEST_CONCURRENCY'),
      QUEUE_REMOVE_ON_COMPLETE: readEnv('QUEUE_REMOVE_ON_COMPLETE'),
      QUEUE_REMOVE_ON_FAIL: readEnv('QUEUE_REMOVE_ON_FAIL'),
      AWS_ACCESS_KEY_ID: readEnv('AWS_ACCESS_KEY_ID'),
      AWS_SECRET_ACCESS_KEY: readEnv('AWS_SECRET_ACCESS_KEY'),
    },
    emptyStringAsUndefined: true,
  });
}

export const env = ingestEnv();
