import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';

import { useTRPC } from '@acme/billing';

export function StripeSuccessRedirect() {
  const navigate = useNavigate();
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  useEffect(() => {
    const timer = setTimeout(() => {
      void queryClient.invalidateQueries(
        trpc.account.getCreditUsage.pathFilter(),
      );
      void queryClient.invalidateQueries(
        trpc.account.getSubscriptionDetails.pathFilter(),
      );
      setTimeout(() => void navigate({ to: '/' }), 1000);
    }, 2000);

    return () => clearTimeout(timer);
  }, [navigate, queryClient, trpc]);

  return null;
}
