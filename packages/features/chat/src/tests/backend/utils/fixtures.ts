import { memory } from '@acme/rag';
import { nsKey, redis } from '@acme/redis';

function generateId(): string {
  return crypto.randomUUID();
}

export function createTestUserId(suffix?: string): string {
  return `user_test_${suffix ?? generateId().slice(0, 8)}`;
}

export function createTestSessionId(): string {
  return generateId();
}

export interface CreateTestChatOptions {
  sessionId?: string;
  userId?: string;
}

export async function createTestChat(opts: CreateTestChatOptions = {}) {
  const sessionId = opts.sessionId ?? createTestSessionId();
  const userId = opts.userId ?? createTestUserId();

  await memory.createThread({
    threadId: sessionId,
    resourceId: userId,
    title: 'Test conversation',
  });

  return { sessionId, userId };
}

export interface CreateTestMessageOptions {
  sessionId: string;
  userId?: string;
  role?: 'user' | 'assistant';
  text?: string;
}

export async function createTestMessage(opts: CreateTestMessageOptions) {
  const role = opts.role ?? 'user';
  const text = opts.text ?? 'Test message';

  await memory.saveMessages({
    messages: [
      {
        id: generateId(),
        role,
        createdAt: new Date(),
        threadId: opts.sessionId,
        resourceId: opts.userId,
        content: { format: 2, parts: [{ type: 'text', text }], content: text },
      },
    ],
  });

  return { sessionId: opts.sessionId, role, text };
}

export async function createTestChatWithMessages(opts: {
  userId?: string;
  sessionId?: string;
  messageCount?: number;
}) {
  const chat = await createTestChat({
    userId: opts.userId,
    sessionId: opts.sessionId,
  });

  const messageCount = opts.messageCount ?? 2;
  const createdMessages = [];

  for (let i = 0; i < messageCount; i++) {
    const role = i % 2 === 0 ? 'user' : 'assistant';
    const msg = await createTestMessage({
      sessionId: chat.sessionId,
      userId: chat.userId,
      role,
      text: `Test message ${i + 1}`,
    });
    createdMessages.push(msg);
  }

  return { chat, messages: createdMessages };
}

export async function setupTestCredits(
  userId: string,
  tier: 'free' | 'pro' | 'enterprise' = 'free',
  remaining = 100,
): Promise<void> {
  const key = nsKey('credits', userId, tier);
  await redis.set(key, remaining.toString());
}

export async function getTestCredits(
  userId: string,
  tier: 'free' | 'pro' | 'enterprise' = 'free',
): Promise<number> {
  const key = nsKey('credits', userId, tier);
  const value = await redis.get(key);
  return value ? Number(value) : 0;
}
