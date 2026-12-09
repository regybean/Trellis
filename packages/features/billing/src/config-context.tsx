'use client';

import { createContext, useContext } from 'react';

export interface BillingConfigValues {
  STRIPE_STANDARD_PLAN_ID: string;
  STRIPE_PRO_PLAN_ID: string;
  STRIPE_PUBLISHABLE_KEY: string;
  STRIPE_MANAGE_BILLING_URL: string;
}

export interface BillingClientConfig extends BillingConfigValues {
  localstripeMode: boolean;
}

const BillingConfigContext = createContext<BillingClientConfig | null>(null);

export function BillingConfigProvider(props: {
  config: BillingConfigValues;
  localstripeMode: boolean;
  children: React.ReactNode;
}) {
  const value: BillingClientConfig = {
    STRIPE_STANDARD_PLAN_ID: props.config.STRIPE_STANDARD_PLAN_ID,
    STRIPE_PRO_PLAN_ID: props.config.STRIPE_PRO_PLAN_ID,
    STRIPE_PUBLISHABLE_KEY: props.config.STRIPE_PUBLISHABLE_KEY,
    STRIPE_MANAGE_BILLING_URL: props.config.STRIPE_MANAGE_BILLING_URL,
    localstripeMode: props.localstripeMode,
  };
  return (
    <BillingConfigContext.Provider value={value}>
      {props.children}
    </BillingConfigContext.Provider>
  );
}

export function useBillingConfig() {
  const config = useContext(BillingConfigContext);
  if (!config) {
    throw new Error(
      'useBillingConfig must be used within a <BillingConfigProvider>. ' +
        'Mount it at the app edge with the narrowed billing env.',
    );
  }
  return config;
}
