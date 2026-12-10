import type Stripe from 'stripe';

import { syncStripeDataToKV } from './stripe-sync';

export const allowedEvents = new Set<Stripe.Event.Type>([
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'customer.subscription.paused',
  'customer.subscription.resumed',
  'customer.subscription.pending_update_applied',
  'customer.subscription.pending_update_expired',
  'customer.subscription.trial_will_end',
  'invoice.paid',
  'invoice.payment_failed',
  'invoice.payment_action_required',
  'invoice.upcoming',
  'invoice.marked_uncollectible',
  'invoice.payment_succeeded',
  'payment_intent.succeeded',
  'payment_intent.payment_failed',
  'payment_intent.canceled',
]);

type SyncFn = (customerId: string) => Promise<unknown>;

export function resolveWebhookEvent(
  event: Stripe.Event,
): { handled: false } | { handled: true; customerId: string } {
  if (!allowedEvents.has(event.type)) return { handled: false };

  const dataObject: unknown = event.data.object;
  const customerId =
    typeof dataObject === 'object' &&
    dataObject !== null &&
    'customer' in dataObject
      ? dataObject.customer
      : undefined;

  if (typeof customerId !== 'string') {
    throw new TypeError(
      `[STRIPE HOOK] ID isn't string.\nEvent type: ${event.type}`,
    );
  }

  return { handled: true, customerId };
}

/**
 * Process a Stripe webhook event and sync the affected customer's data to the
 * KV store. `sync` is injectable for testing; defaults to the real sync.
 */
export async function processEvent(
  event: Stripe.Event,
  sync: SyncFn = syncStripeDataToKV,
): Promise<void> {
  const resolved = resolveWebhookEvent(event);
  if (!resolved.handled) return;
  await sync(resolved.customerId);
}
