import { TRPCError } from '@trpc/server';

export enum BillingErrorCode {
  NoDefaultPrice = 'BILLING_NO_DEFAULT_PRICE',
  ActiveSubscription = 'BILLING_ACTIVE_SUBSCRIPTION',
  CustomerManagementFailed = 'BILLING_CUSTOMER_MANAGEMENT_FAILED',
  NoEmail = 'BILLING_NO_EMAIL',
  NoCustomer = 'BILLING_NO_CUSTOMER',
  StripeUnavailable = 'BILLING_STRIPE_UNAVAILABLE',
  DevOnly = 'BILLING_DEV_ONLY',
  MissingPlan = 'BILLING_MISSING_PLAN',
  MissingOrigin = 'BILLING_MISSING_ORIGIN',
}

type BillingTRPCCode =
  | 'BAD_REQUEST'
  | 'INTERNAL_SERVER_ERROR'
  | 'PRECONDITION_FAILED';

export function billingError(
  code: BillingErrorCode,
  trpcCode: BillingTRPCCode,
  humanMessage: string,
): TRPCError {
  return new TRPCError({
    code: trpcCode,
    message: code,
    cause: new Error(humanMessage),
  });
}

const CODE_BY_VALUE = new Map<string, BillingErrorCode>(
  Object.values(BillingErrorCode).map((code) => [code, code]),
);

function messageOf(error: unknown): string | null {
  if (typeof error !== 'object' || error === null || !('message' in error)) {
    return null;
  }
  const { message } = error;
  return typeof message === 'string' ? message : null;
}

export function toBillingErrorCode(error: unknown): BillingErrorCode | null {
  const message = messageOf(error);
  return message === null ? null : (CODE_BY_VALUE.get(message) ?? null);
}
