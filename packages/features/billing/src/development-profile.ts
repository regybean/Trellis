// See ../docs/adr/0001-localstripe-dev-billing.md
export const BILLING_DEVELOPMENT_PROFILE = {
  STRIPE_STANDARD_PLAN_ID: 'prod_dev_standard',
  STRIPE_PRO_PLAN_ID: 'prod_dev_pro',
  STRIPE_PUBLISHABLE_KEY: 'pk_test_localstripe',
  STRIPE_MANAGE_BILLING_URL: 'http://localhost:3000/billing',
  STRIPE_CONNECTION: {
    mode: 'localstripe',
    apiBase: 'http://localhost:8420',
  },
  STRIPE_CHECKOUT_SUCCESS_PATH: '/billing?success=true',
  STRIPE_CHECKOUT_CANCEL_PATH: '/billing?canceled=true',
  STRIPE_SECRET_KEY: 'sk_test_localstripe',
  STRIPE_WEBHOOK_SECRET: 'whsec_localstripe',
} as const;
