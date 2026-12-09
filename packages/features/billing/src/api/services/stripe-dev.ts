import type Stripe from 'stripe';

import type { SubscriptionTier } from '@acme/subscriptions';
import { getStripeCustomerId, setStripeCustomerId } from '@acme/subscriptions';
import { setSpanAttributes } from '@acme/telemetry/server';

import type { STRIPE_SUB_CACHE } from './stripe-client';
import { billingError, BillingErrorCode } from '../../utils/stripe-errors';
import { getStripe, localstripeMode } from './stripe-client';
import { syncStripeDataToKV } from './stripe-sync';

async function resolveCustomerId(
  email: string,
  userId: string,
): Promise<string> {
  const stripe = getStripe();
  const existing = await getStripeCustomerId(userId);
  if (existing) {
    const customer = await stripe.customers.retrieve(existing);
    if (!customer.deleted) return existing;
  }
  const created = await stripe.customers.create({
    email,
    metadata: { userId },
  });
  await setStripeCustomerId(userId, created.id);
  return created.id;
}

/**
 * localstripe models the legacy Plans API, so we look the plan up by the
 * product the tier maps to rather than hard-coding seed plan IDs.
 */
async function findPlanForProduct(productId: string): Promise<Stripe.Plan> {
  const stripe = getStripe();
  const plans = await stripe.plans.list({ limit: 100 });
  const plan = plans.data.find((p) => {
    const ref = p.product;
    return (typeof ref === 'string' ? ref : ref?.id) === productId;
  });
  if (!plan) {
    throw billingError(
      BillingErrorCode.MissingPlan,
      'PRECONDITION_FAILED',
      `No localstripe plan for product ${productId}; run pnpm infra:up to seed.`,
    );
  }
  return plan;
}

export async function setUserTier(args: {
  userId: string;
  email: string;
  tier: SubscriptionTier;
  productId?: string;
}): Promise<STRIPE_SUB_CACHE> {
  const { userId, email, tier, productId } = args;

  if (!localstripeMode) {
    throw billingError(
      BillingErrorCode.DevOnly,
      'PRECONDITION_FAILED',
      'setUserTier is only available in local dev with localstripe',
    );
  }

  const stripe = getStripe();
  const customerId = await resolveCustomerId(email, userId);

  const existing = await stripe.subscriptions.list({
    customer: customerId,
    status: 'all',
    limit: 100,
  });
  for (const sub of existing.data) {
    if (sub.status !== 'canceled') {
      await stripe.subscriptions.cancel(sub.id);
    }
  }

  if (tier !== 'Basic') {
    if (!productId) {
      throw billingError(
        BillingErrorCode.MissingPlan,
        'BAD_REQUEST',
        `No product id supplied for tier ${tier}`,
      );
    }
    const plan = await findPlanForProduct(productId);

    // Attach localstripe's built-in 4242 test card and make it the customer's
    // default so the first invoice is paid immediately — otherwise the
    // subscription stays `incomplete` and never becomes `active`. localstripe's
    // subscription create doesn't accept default_payment_method (only the
    // customer-level invoice_settings default), and the subscription inherits
    // it from there.
    const pm = await stripe.paymentMethods.attach('pm_card_visa', {
      customer: customerId,
    });
    await stripe.customers.update(customerId, {
      invoice_settings: { default_payment_method: pm.id },
    });

    await stripe.subscriptions.create({
      customer: customerId,
      items: [{ plan: plan.id }],
    });
  }

  const subData = await syncStripeDataToKV(customerId);

  setSpanAttributes({
    'admin.action': 'set_user_tier',
    'admin.target_user_id': userId,
    'admin.tier': tier,
    'admin.subscription_status': subData.status,
  });

  return subData;
}
