'use client';

import React from 'react';
import { useMutation } from '@tanstack/react-query';
import { TRPCClientError } from '@trpc/client';
import { CreditCard } from 'lucide-react';
import { toast } from 'react-toastify';

import { useGenericErrorHandler } from '@acme/hooks';

import { useTRPC } from '../trpc/react';
import { BillingErrorCode, toBillingErrorCode } from '../utils/stripe-errors';

const REDIRECT_TOAST_OPTS = {
  autoClose: 1000,
  closeButton: true,
  icon: () => React.createElement(CreditCard, { className: 'h-4 w-4' }),
};

const ERROR_TOAST_OPTS = { autoClose: 4000, closeButton: true } as const;

const BILLING_ERROR_TOASTS: Record<BillingErrorCode, string> = {
  [BillingErrorCode.NoDefaultPrice]:
    '❌ Product configuration error: Missing default price',
  [BillingErrorCode.ActiveSubscription]:
    '⚠️ You already have an active subscription',
  [BillingErrorCode.CustomerManagementFailed]:
    '❌ Customer account error: Please try again',
  [BillingErrorCode.NoEmail]:
    '❌ Account setup required: Please add an email address',
  [BillingErrorCode.NoCustomer]: '❌ No existing Stripe customer found',
  [BillingErrorCode.StripeUnavailable]:
    '❌ Stripe service error: Please try again later',
  [BillingErrorCode.DevOnly]: '❌ This action is only available in local dev',
  [BillingErrorCode.MissingPlan]:
    '❌ Billing plan not configured: run the localstripe seed',
  [BillingErrorCode.MissingOrigin]:
    '❌ Billing is misconfigured: checkout origin unavailable',
};

const BILLING_PORTAL_MESSAGE = 'Redirecting to Stripe dashboard...';

export interface BillingRedirectMessages {
  checkout?: string;
}

export function useBillingRedirect(messages: BillingRedirectMessages = {}) {
  const { checkout: checkoutMessage = 'Redirecting to checkout...' } = messages;

  const trpc = useTRPC();
  const handleGenericError = useGenericErrorHandler();

  const [redirectUrl, setRedirectUrl] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (redirectUrl) {
      globalThis.location.href = redirectUrl;
    }
  }, [redirectUrl]);

  const handleBillingError = (error: unknown) => {
    if (error instanceof TRPCClientError) {
      const code = toBillingErrorCode(error);
      if (code) {
        toast.error(BILLING_ERROR_TOASTS[code], ERROR_TOAST_OPTS);
        return;
      }
      handleGenericError(error);
      return;
    }
    handleGenericError();
  };

  const createCheckoutSession = useMutation(
    trpc.account.createCheckoutSession.mutationOptions({
      onSuccess: (data) => {
        if (data.checkoutUrl) {
          toast.success(checkoutMessage, REDIRECT_TOAST_OPTS);
          setRedirectUrl(data.checkoutUrl);
        } else {
          toast.error('Failed to create checkout session');
        }
      },
      onError: handleBillingError,
    }),
  );

  const createDashboardSession = useMutation(
    trpc.account.createDashboardSession.mutationOptions({
      onSuccess: (data) => {
        toast.success(BILLING_PORTAL_MESSAGE, REDIRECT_TOAST_OPTS);
        setRedirectUrl(data.billingPortalUrl);
      },
      onError: handleBillingError,
    }),
  );

  return {
    checkout: (productId: string) =>
      createCheckoutSession.mutate({ productId }),
    openBillingPortal: () => createDashboardSession.mutate(),
    handleBillingError,
    isPending:
      createCheckoutSession.isPending || createDashboardSession.isPending,
  };
}
