import { redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeaders } from '@tanstack/react-start/server';

import { localstripeMode, syncStripeDataToKV } from '@acme/billing/server';
import { logger } from '@acme/logger';
import { getStripeCustomerId } from '@acme/subscriptions';

import { auth } from '~/lib/auth-server';

// @acme/billing ADR 0001
export const getLocalstripeMode = createServerFn({ method: 'GET' }).handler(
  () => localstripeMode,
);

// @acme/auth ADR 0001
export const syncStripeOnSuccess = createServerFn({ method: 'POST' }).handler(
  async () => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() });
    if (!session) {
      throw redirect({ to: '/sign-in' });
    }

    const stripeCustomerId = await getStripeCustomerId(session.user.id);
    if (!stripeCustomerId) {
      throw redirect({ to: '/' });
    }

    try {
      await syncStripeDataToKV(stripeCustomerId);
    } catch (error) {
      logger.warn(
        { err: error, stripeCustomerId },
        'stripe success sync failed; webhooks reconcile',
      );
    }
  },
);
