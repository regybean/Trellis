import type { TestEntitlementsOptions } from '@acme/entitlements/testing';
import type { InjectedUser } from '@acme/trpc';
import type { FeatureTestContextOptions } from '@acme/trpc/testing';
import { createMockEntitlements } from '@acme/entitlements/testing';
import { mastraMessages, mastraThreads } from '@acme/rag/schema';
import { flushTestDb } from '@acme/redis/testing';
import {
  createTestContext as createBaseTestContext,
  createMockSession,
} from '@acme/trpc/testing';

import { messageDataSource } from '../../../api/schemas/message-source-schema';
import { db } from '../../../api/trpc';

export interface TestContextOptions
  extends FeatureTestContextOptions, TestEntitlementsOptions {}

export function createTestContext({
  userId,
  role,
  ...entitlements
}: TestContextOptions) {
  const user: InjectedUser = { id: userId, role };
  return createBaseTestContext({
    session: createMockSession(user),
    entitlements: createMockEntitlements(entitlements),
  });
}

export async function cleanupTestData() {
  await db.delete(messageDataSource);

  try {
    await db.delete(mastraMessages);
    await db.delete(mastraThreads);
  } catch {
    // Mastra tables are created lazily; nothing to clean if absent.
  }

  await flushTestDb();
}
