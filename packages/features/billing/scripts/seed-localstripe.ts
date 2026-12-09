import Stripe from 'stripe';

import { env, toPlanIds } from '../src/env';
import { seedLocalstripePlans } from '../src/testing';

const connection = env.STRIPE_CONNECTION;
if (connection.mode === 'real') {
  console.log('Stripe connection is real — using real Stripe, skipping seed.');
  process.exit(0);
}

const apiBase = connection.apiBase;
const url = new URL(apiBase);
const isHttps = url.protocol === 'https:';
const stripe = new Stripe(
  process.env.STRIPE_SECRET_KEY ?? 'sk_test_localstripe',
  {
    httpClient: Stripe.createFetchHttpClient(),
    host: url.hostname,
    port: Number(url.port) || (isHttps ? 443 : 80),
    protocol: isHttps ? 'https' : 'http',
  },
);

async function registerWebhook() {
  // localstripe-only endpoint: it signs and delivers events to this URL using
  // `secret`. The URL is resolved from inside the localstripe container, hence
  // host.docker.internal (the host where Next.js runs).
  const webhookUrl =
    process.env.STRIPE_DEV_WEBHOOK_URL ??
    'http://host.docker.internal:3000/api/stripe';
  const secret = process.env.STRIPE_WEBHOOK_SECRET ?? 'whsec_localstripe';

  const res = await fetch(`${apiBase}/_config/webhooks/localstripe-dev`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ url: webhookUrl, secret }),
  });

  if (!res.ok) {
    throw new Error(
      `Failed to register localstripe webhook (${res.status}): ${await res.text()}`,
    );
  }
  console.log(`  webhook → ${webhookUrl}`);
}

async function main() {
  console.log(`Seeding localstripe at ${apiBase} …`);

  const seeded = await seedLocalstripePlans(stripe, toPlanIds(env));
  for (const plan of seeded) {
    console.log(
      `  ${plan.productName}: ${plan.productId} / ${plan.planId} (${plan.amount} gbp)`,
    );
  }

  await registerWebhook();
  console.log('localstripe seed complete.');
}

main().catch((error: unknown) => {
  console.error('localstripe seed failed:', error);
  process.exit(1);
});
