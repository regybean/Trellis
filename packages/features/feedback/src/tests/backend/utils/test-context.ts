import type { InjectedUser } from '@acme/trpc';
import type { FeatureTestContextOptions } from '@acme/trpc/testing';
import { mastraMessages, mastraThreads } from '@acme/rag/schema';
import { flushTestDb } from '@acme/redis/testing';
import {
  createTestContext as createBaseTestContext,
  createMockSession,
} from '@acme/trpc/testing';

import { messageFeedback } from '../../../api/schemas/feedback-schema';
import { db } from '../../../api/trpc';

export type TestContextOptions = FeatureTestContextOptions;

export function createTestContext({ userId, role }: TestContextOptions) {
  const user: InjectedUser = { id: userId, role };
  return createBaseTestContext({ session: createMockSession(user) });
}

export async function cleanupTestData() {
  try {
    await db.delete(messageFeedback);
  } catch {
    // Table might not exist yet — nothing to clean.
  }

  try {
    await db.delete(mastraMessages);
    await db.delete(mastraThreads);
  } catch {
    // Mastra tables are created lazily; ignore if absent.
  }

  await flushTestDb();
}
