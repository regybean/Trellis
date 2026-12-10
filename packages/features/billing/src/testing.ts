// See ../docs/adr/0001-localstripe-dev-billing.md
import type Stripe from 'stripe';

import type { PlanIds } from '@acme/subscriptions';
import type { InfraDescriptor } from '@acme/test-utils/infra';

export const LOCALSTRIPE_IMAGE = 'adrienverge/localstripe:1.15.10';

export const localstripeContainer: InfraDescriptor = {
  name: 'billing',
  image: LOCALSTRIPE_IMAGE,
  containerPort: 8420,
  wait: { kind: 'http', path: '/js.stripe.com/v3/' },
  provides: (host, port) => ({
    STRIPE_CONNECTION: JSON.stringify({
      mode: 'localstripe',
      apiBase: `http://${host}:${port}`,
    }),
  }),
};

interface LocalstripePlanSeed {
  productId: string;
  productName: string;
  planId: string;
  amount: number;
}

export const localstripePlanSeeds = ({
  standardPlanId,
  proPlanId,
}: PlanIds): LocalstripePlanSeed[] => [
  {
    productId: standardPlanId,
    productName: 'Standard',
    planId: 'price_dev_standard',
    amount: 3000,
  },
  {
    productId: proPlanId,
    productName: 'Pro',
    planId: 'price_dev_pro',
    amount: 8000,
  },
];

export async function seedLocalstripePlans(
  stripe: Stripe,
  planIds: PlanIds,
): Promise<LocalstripePlanSeed[]> {
  const seeds = localstripePlanSeeds(planIds);

  for (const seed of seeds) {
    try {
      await stripe.products.retrieve(seed.productId);
    } catch {
      await stripe.products.create({
        id: seed.productId,
        name: seed.productName,
      });
    }

    try {
      await stripe.plans.retrieve(seed.planId);
    } catch {
      await stripe.plans.create({
        id: seed.planId,
        product: seed.productId,
        amount: seed.amount,
        currency: 'gbp',
        interval: 'month',
      });
    }
  }

  return seeds;
}
