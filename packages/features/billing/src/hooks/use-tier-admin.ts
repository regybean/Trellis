'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useBillingConfig } from '../config-context';
import { useTRPC } from '../trpc/react';

export const TIERS = ['Basic', 'Standard', 'Pro'] as const;
export type Tier = (typeof TIERS)[number];

export function useTierAdmin(user: { id: string; email: string }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const config = useBillingConfig();

  const productForTier = (tier: Tier) =>
    tier === 'Pro' ? config.STRIPE_PRO_PLAN_ID : config.STRIPE_STANDARD_PLAN_ID;

  const setUserTier = useMutation(
    trpc.account.setUserTier.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries(
          trpc.account.getUserSubscription.pathFilter(),
        );
        void queryClient.invalidateQueries(
          trpc.account.getUserRateLimitStatus.pathFilter(),
        );
        void queryClient.invalidateQueries(
          trpc.account.getCreditUsage.pathFilter(),
        );
      },
    }),
  );

  return {
    setTier: (tier: Tier, onDone: () => void) =>
      setUserTier.mutate(
        {
          userId: user.id,
          email: user.email,
          tier,
          productId: productForTier(tier),
        },
        { onSuccess: onDone },
      ),
    isPending: setUserTier.isPending,
    error: setUserTier.error,
    isSuccess: setUserTier.isSuccess,
  };
}
