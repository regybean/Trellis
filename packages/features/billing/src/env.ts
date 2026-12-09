import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod/v4';

import { jsonEnv, readEnv, resolveAppEnv, withProfiles } from '@acme/env';

import type { BillingConfigValues } from './config-context';
import { BILLING_DEVELOPMENT_PROFILE } from './development-profile';

const appEnv = resolveAppEnv(process.env.APP_ENV);

// See ../docs/adr/0001-localstripe-dev-billing.md
export const stripeConnectionSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('localstripe'), apiBase: z.url() }),
  z.object({ mode: z.literal('real') }),
]);

export type StripeConnection = z.output<typeof stripeConnectionSchema>;

// See ../docs/adr/0001-localstripe-dev-billing.md
export function billingEnv() {
  return createEnv({
    clientPrefix: 'NEXT_PUBLIC_',
    client: {},
    shared: {
      NODE_ENV: z.enum(['development', 'production', 'test']),
      STRIPE_STANDARD_PLAN_ID: z.string().nonempty(),
      STRIPE_PRO_PLAN_ID: z.string().nonempty(),
      STRIPE_PUBLISHABLE_KEY: z.string().nonempty(),
      STRIPE_MANAGE_BILLING_URL: z.url(),
    },
    server: {
      STRIPE_CONNECTION: jsonEnv(stripeConnectionSchema),
      STRIPE_CHECKOUT_SUCCESS_PATH: z.string().nonempty(),
      STRIPE_CHECKOUT_CANCEL_PATH: z.string().nonempty(),
      STRIPE_SECRET_KEY: z.string().nonempty(),
      STRIPE_WEBHOOK_SECRET: z.string().nonempty(),
    },
    createFinalSchema: (shape) =>
      withProfiles(shape, appEnv, {
        default: { ...BILLING_DEVELOPMENT_PROFILE, NODE_ENV: 'development' },
        staging: {
          STRIPE_STANDARD_PLAN_ID: 'prod_T2b3wYAaSPayq9',
          STRIPE_PRO_PLAN_ID: 'prod_T2b3IQlAZbsiAH',
          STRIPE_PUBLISHABLE_KEY:
            'pk_test_51RCceGPMjvKXpTVIC6GbUmud0VtKq0OeQuu5DUuX7KolMPPQKWsQLWxIiZLv0m3nXtcnJYCTl9GTJr45Vfa0vsLV005TSeKEgA',
          STRIPE_MANAGE_BILLING_URL:
            'https://billing.stripe.com/p/login/test_7sYfZjfjG6Ve6W14CU48000',
          STRIPE_CONNECTION: { mode: 'real' },
          STRIPE_SECRET_KEY: undefined,
          STRIPE_WEBHOOK_SECRET: undefined,
        },
        production: {
          STRIPE_STANDARD_PLAN_ID: 'prod_T6IOFQdnQkkQxn',
          STRIPE_PRO_PLAN_ID: 'prod_T6IPb2IkIlxhUQ',
          STRIPE_PUBLISHABLE_KEY:
            'pk_live_51RCce7AuOyPJ7lEcthxkxlqdqFTSijKQo6H2rJosbB2xYKzO6QfaS2BbkMWS2L9nwwxhusIJIvcu2RCSWi0od8Oj00tgu1fwjl',
          STRIPE_MANAGE_BILLING_URL:
            'https://billing.stripe.com/p/login/5kQ7sK6VG0XffTresjdjO00',
          STRIPE_CONNECTION: { mode: 'real' },
          STRIPE_SECRET_KEY: undefined,
          STRIPE_WEBHOOK_SECRET: undefined,
        },
      }),
    runtimeEnv: {
      NODE_ENV: process.env.NODE_ENV,
      STRIPE_STANDARD_PLAN_ID: readEnv('STRIPE_STANDARD_PLAN_ID'),
      STRIPE_PRO_PLAN_ID: readEnv('STRIPE_PRO_PLAN_ID'),
      STRIPE_PUBLISHABLE_KEY: readEnv('STRIPE_PUBLISHABLE_KEY'),
      STRIPE_MANAGE_BILLING_URL: readEnv('STRIPE_MANAGE_BILLING_URL'),
      STRIPE_CONNECTION: readEnv('STRIPE_CONNECTION'),
      STRIPE_CHECKOUT_SUCCESS_PATH: readEnv('STRIPE_CHECKOUT_SUCCESS_PATH'),
      STRIPE_CHECKOUT_CANCEL_PATH: readEnv('STRIPE_CHECKOUT_CANCEL_PATH'),
      STRIPE_SECRET_KEY: readEnv('STRIPE_SECRET_KEY'),
      STRIPE_WEBHOOK_SECRET: readEnv('STRIPE_WEBHOOK_SECRET'),
    },
    emptyStringAsUndefined: true,
  });
}

export const env = billingEnv();

export const toPlanIds = (config: BillingConfigValues) => ({
  standardPlanId: config.STRIPE_STANDARD_PLAN_ID,
  proPlanId: config.STRIPE_PRO_PLAN_ID,
});

export const toBillingClientConfig = (config: BillingConfigValues) => ({
  STRIPE_STANDARD_PLAN_ID: config.STRIPE_STANDARD_PLAN_ID,
  STRIPE_PRO_PLAN_ID: config.STRIPE_PRO_PLAN_ID,
  STRIPE_PUBLISHABLE_KEY: config.STRIPE_PUBLISHABLE_KEY,
  STRIPE_MANAGE_BILLING_URL: config.STRIPE_MANAGE_BILLING_URL,
});
