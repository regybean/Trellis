// See ../docs/adr/0001-localstripe-dev-billing.md
import { BILLING_DEVELOPMENT_PROFILE } from './development-profile';

const mode: string = BILLING_DEVELOPMENT_PROFILE.STRIPE_CONNECTION.mode;

export const PROVISIONING = {
  billing: { needed: mode === 'localstripe' },
};
