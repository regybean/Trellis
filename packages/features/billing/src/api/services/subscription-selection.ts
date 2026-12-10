import type Stripe from 'stripe';

const STATUS_PRECEDENCE: readonly Stripe.Subscription.Status[] = [
  'active',
  'trialing',
  'past_due',
  'unpaid',
  'incomplete',
  'paused',
  'canceled',
  'incomplete_expired',
];

const rank = (status: Stripe.Subscription.Status) => {
  const index = STATUS_PRECEDENCE.indexOf(status);
  return index === -1 ? STATUS_PRECEDENCE.length : index;
};

interface RankableSubscription {
  status: Stripe.Subscription.Status;
  created: number;
}

export function selectCurrentSubscription<T extends RankableSubscription>(
  subscriptions: readonly T[],
): T | undefined {
  let current: T | undefined;

  for (const candidate of subscriptions) {
    if (!current || describesBetter(candidate, current)) current = candidate;
  }

  return current;
}

function describesBetter(
  candidate: RankableSubscription,
  incumbent: RankableSubscription,
) {
  const byStatus = rank(candidate.status) - rank(incumbent.status);
  if (byStatus !== 0) return byStatus < 0;

  return candidate.created > incumbent.created;
}
