'use client';

import { useQuery } from '@tanstack/react-query';

import { useAuthStatus } from '@acme/hooks';

import { useTRPC } from '../trpc/react';

export function useSubscriptionDetails() {
  const trpc = useTRPC();
  const { isSignedIn, isLoaded } = useAuthStatus();

  const subscription = useQuery(
    trpc.account.getSubscriptionDetails.queryOptions(undefined, {
      enabled: isLoaded && isSignedIn,
    }),
  );

  const creditUsage = useQuery(
    trpc.account.getCreditUsage.queryOptions(undefined, {
      enabled: isLoaded && isSignedIn,
    }),
  );

  return {
    subscriptionData: subscription.data,
    creditUsageData: creditUsage.data,
    isLoading: subscription.isPending || creditUsage.isPending,
    isError: subscription.isError || creditUsage.isError,
  };
}
