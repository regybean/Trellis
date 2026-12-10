'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

import { useBillingSync } from '../../hooks/use-billing-sync';

export function StripeSuccessRedirect() {
  const router = useRouter();
  const { invalidateSubscription } = useBillingSync();

  useEffect(() => {
    const timer = setTimeout(() => {
      invalidateSubscription();
      router.push('/');
    }, 3000);
    return () => clearTimeout(timer);
  }, [router, invalidateSubscription]);

  return null;
}
