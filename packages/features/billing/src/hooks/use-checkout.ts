'use client';

import { useBillingRedirect } from './use-billing-redirect';

export function useCheckout() {
  const { checkout, openBillingPortal, isPending } = useBillingRedirect();
  return { checkout, openBillingPortal, isPending };
}
