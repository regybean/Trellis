'use client';

import { useQueryClient } from '@tanstack/react-query';

import { useTRPC } from '../trpc/react';

export function useBillingSync() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  return {
    invalidateSubscription: () => {
      void queryClient.invalidateQueries(
        trpc.account.getCreditUsage.pathFilter(),
      );
      void queryClient.invalidateQueries(
        trpc.account.getSubscriptionDetails.pathFilter(),
      );
    },
  };
}
