import type { TestEntitlementsOptions } from '@acme/entitlements/testing';
import type { InjectedUser } from '@acme/trpc';
import type { FeatureTestContextOptions } from '@acme/trpc/testing';
import { createMockEntitlements } from '@acme/entitlements/testing';
import { flushTestDb } from '@acme/redis/testing';
import {
  createTestContext as createBaseTestContext,
  createMockSession,
} from '@acme/trpc/testing';

export interface TestContextOptions
  extends FeatureTestContextOptions, TestEntitlementsOptions {}

export function createTestContext({
  userId,
  role,
  ...entitlements
}: TestContextOptions) {
  const user: InjectedUser = {
    id: userId,
    role,
    email: 'test@example.com',
  };
  return createBaseTestContext({
    session: createMockSession(user),
    entitlements: createMockEntitlements(entitlements),
  });
}

export async function cleanupTestData() {
  await flushTestDb();
}
