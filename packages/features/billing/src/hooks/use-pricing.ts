'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'react-toastify';

import { useAuthStatus } from '@acme/hooks';

import type { PricingPlan } from '../data/pricing-data';
import type { ButtonState } from '../lib/plan-selection';
import { useBillingConfig } from '../config-context';
import { buildPricingPlans } from '../data/pricing-data';
import { toPlanIds } from '../env';
import { getButtonState } from '../lib/plan-selection';
import { useTRPC } from '../trpc/react';
import { useBillingRedirect } from './use-billing-redirect';

export interface PricingCard {
  plan: PricingPlan;
  buttonState: ButtonState;
  isProcessing: boolean;
}

export function usePricing() {
  const trpc = useTRPC();
  const { isSignedIn, isLoaded } = useAuthStatus();
  const config = useBillingConfig();
  const { localstripeMode } = config;
  const planIds = toPlanIds(config);
  const pricingPlans = buildPricingPlans(planIds);

  const subscription = useQuery(
    trpc.account.getSubscriptionDetails.queryOptions(undefined, {
      enabled: isLoaded && isSignedIn,
    }),
  );

  const redirect = useBillingRedirect();
  const [processingPlanId, setProcessingPlanId] = React.useState<string | null>(
    null,
  );

  const selectPlan = (plan: PricingPlan) => {
    if (!isLoaded) return;

    if (!isSignedIn) {
      globalThis.location.href = '/sign-in';
      return;
    }

    // localstripe has no Checkout/billing-portal API, so the CTAs can't work in
    // dev — grant tiers from the admin page instead.
    if (localstripeMode) {
      toast.info('Checkout is unavailable in dev — set tiers from /admin.');
      return;
    }

    const currentSubscription = subscription.data?.subscription ?? 'Basic';

    setProcessingPlanId(plan.id);

    if (currentSubscription === 'Basic') {
      redirect.checkout(plan.id);
    } else {
      redirect.openBillingPortal();
    }
  };

  const cards: PricingCard[] = pricingPlans.map((plan) => ({
    plan,
    buttonState: getButtonState(
      plan,
      subscription.data?.subscription,
      subscription.isPending,
      isSignedIn,
      isLoaded,
    ),
    isProcessing: redirect.isPending && processingPlanId === plan.id,
  }));

  return { cards, selectPlan, localstripeMode, planIds };
}
