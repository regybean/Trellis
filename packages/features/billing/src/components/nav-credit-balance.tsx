'use client';

import { Skeleton } from '@acme/ui';

import { useSubscriptionDetails } from '../hooks/use-subscription-details';

// See ../../docs/adr/0002-credit-balance-display-belongs-to-billing.md
export function NavCreditBalance() {
  const { subscriptionData, creditUsageData, isLoading, isError } =
    useSubscriptionDetails();

  if (isLoading) {
    return (
      <div className="space-y-1.5 px-2 py-1.5">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-1.5 w-full" />
      </div>
    );
  }

  if (isError || !subscriptionData || !creditUsageData) return null;

  const { remaining, limit } = creditUsageData;

  const usedPercentage = Math.min(
    100,
    Math.max(0, creditUsageData.usagePercentage),
  );

  return (
    <div className="space-y-1.5 px-2 py-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-foreground text-sm font-medium">
          {subscriptionData.subscription} plan
        </span>
        <span className="text-muted-foreground text-xs">
          {remaining.toLocaleString()} / {limit.toLocaleString()}
        </span>
      </div>
      <div
        className="bg-muted h-1.5 w-full overflow-hidden rounded-full"
        role="progressbar"
        aria-valuenow={usedPercentage}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Credits used"
      >
        <div
          className="bg-primary h-full rounded-full"
          style={{ width: `${usedPercentage}%` }}
        />
      </div>
      <span className="text-muted-foreground block text-xs">
        credits remaining
      </span>
    </div>
  );
}
