import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod/v4';

import { readEnv, resolveAppEnv, webappSchema, withProfiles } from '@acme/env';

const appEnv = resolveAppEnv(process.env.APP_ENV);

export function chatEnv() {
  return createEnv({
    clientPrefix: 'NEXT_PUBLIC_',
    shared: {
      NODE_ENV: z.enum(['development', 'production', 'test']),
      NEXT_PUBLIC_WEBAPP: webappSchema,
    },
    client: {
      NEXT_PUBLIC_APP_VERSION: z.string(),
    },
    server: {
      CREDITS_PER_TURN: z.coerce.number().int().nonnegative(),
      INFLIGHT_LOCK_TTL: z.coerce.number().int().positive(),
      ABORT_SIGNAL_TTL: z.coerce.number().int().positive(),
      STREAM_POST_TERMINAL_TTL: z.coerce.number().int().positive(),
      STREAM_SAFETY_TTL: z.coerce.number().int().positive(),
      POLL_INTERVAL_MS: z.coerce.number().int().positive(),
      QUEUE_REMOVE_ON_COMPLETE: z.coerce.number().int().nonnegative(),
      QUEUE_REMOVE_ON_FAIL: z.coerce.number().int().nonnegative(),
    },
    createFinalSchema: (shape) =>
      withProfiles(shape, appEnv, {
        default: {
          NODE_ENV: 'development',
          NEXT_PUBLIC_APP_VERSION: '0.0.0',
          CREDITS_PER_TURN: 1,
          INFLIGHT_LOCK_TTL: 600,
          ABORT_SIGNAL_TTL: 600,
          STREAM_POST_TERMINAL_TTL: 60,
          STREAM_SAFETY_TTL: 600,
          POLL_INTERVAL_MS: 100,
          QUEUE_REMOVE_ON_COMPLETE: 1000,
          QUEUE_REMOVE_ON_FAIL: 1000,
        },
        staging: {},
        production: {},
      }),
    runtimeEnv: {
      NODE_ENV: process.env.NODE_ENV,
      NEXT_PUBLIC_WEBAPP: process.env.NEXT_PUBLIC_WEBAPP,
      NEXT_PUBLIC_APP_VERSION: process.env.NEXT_PUBLIC_APP_VERSION,
      CREDITS_PER_TURN: readEnv('CREDITS_PER_TURN'),
      INFLIGHT_LOCK_TTL: readEnv('INFLIGHT_LOCK_TTL'),
      ABORT_SIGNAL_TTL: readEnv('ABORT_SIGNAL_TTL'),
      STREAM_POST_TERMINAL_TTL: readEnv('STREAM_POST_TERMINAL_TTL'),
      STREAM_SAFETY_TTL: readEnv('STREAM_SAFETY_TTL'),
      POLL_INTERVAL_MS: readEnv('POLL_INTERVAL_MS'),
      QUEUE_REMOVE_ON_COMPLETE: readEnv('QUEUE_REMOVE_ON_COMPLETE'),
      QUEUE_REMOVE_ON_FAIL: readEnv('QUEUE_REMOVE_ON_FAIL'),
    },
    emptyStringAsUndefined: true,
  });
}

export const env = chatEnv();
