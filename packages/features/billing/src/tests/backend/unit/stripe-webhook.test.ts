import type Stripe from 'stripe';
import { describe, expect, it } from 'vitest';

import {
  allowedEvents,
  resolveWebhookEvent,
} from '../../../api/services/stripe-webhook';

function makeEvent(type: string, dataObject: unknown): Stripe.Event {
  return { type, data: { object: dataObject } } as unknown as Stripe.Event;
}

describe('resolveWebhookEvent', () => {
  it('ignores untracked event types', () => {
    const event = makeEvent('customer.created', { customer: 'cus_123' });
    expect(resolveWebhookEvent(event)).toEqual({ handled: false });
  });

  it('routes a tracked event to its customer id', () => {
    const type = 'customer.subscription.updated';
    expect(allowedEvents.has(type)).toBe(true);
    const event = makeEvent(type, { customer: 'cus_abc' });
    expect(resolveWebhookEvent(event)).toEqual({
      handled: true,
      customerId: 'cus_abc',
    });
  });

  it('throws when a tracked event carries a non-string customer id', () => {
    const event = makeEvent('invoice.paid', { customer: 12_345 });
    expect(() => resolveWebhookEvent(event)).toThrow(TypeError);
  });

  it('throws when a tracked event has no customer field', () => {
    const event = makeEvent('invoice.paid', {});
    expect(() => resolveWebhookEvent(event)).toThrow(TypeError);
  });
});
