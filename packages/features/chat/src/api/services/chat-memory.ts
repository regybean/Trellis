import type { OwnedThread } from '@acme/rag';
import { memory } from '@acme/rag';

import type { Message } from '../schemas/message-schema';

export type Conversation = OwnedThread;

type DBMessage = Awaited<ReturnType<typeof memory.recall>>['messages'][number];

export const NEW_CONVERSATION_TITLE = 'New conversation';

export function isFirstTurn(title?: string) {
  return !title || title === NEW_CONVERSATION_TITLE;
}

export function toConversation(thread: Conversation) {
  return {
    sessionId: thread.id,
    userId: thread.resourceId,
    createdAt: thread.createdAt,
  };
}

function folderIdOf(metadata: Conversation['metadata']) {
  const value = metadata?.folderId;
  return typeof value === 'string' ? value : null;
}

export function toConversationSummary(thread: Conversation) {
  return {
    sessionId: thread.id,
    title: thread.title ?? NEW_CONVERSATION_TITLE,
    updatedAt: thread.updatedAt,
    folderId: folderIdOf(thread.metadata),
  };
}

function partsToText(content: DBMessage['content']) {
  if (typeof content === 'string') return content;
  let text = '';
  for (const part of content.parts) {
    if (part.type === 'text') text += part.text;
  }
  if (!text && typeof content.content === 'string') text = content.content;
  return text;
}

export function toMessages(
  dbMessages: DBMessage[],
  sessionId: string,
): Message[] {
  return dbMessages
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({
      id: m.id,
      sessionId,
      role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
      text: partsToText(m.content),
      timestamp: m.createdAt,
    }));
}

export async function createConversation(sessionId: string, userId: string) {
  return memory.createThread({
    threadId: sessionId,
    resourceId: userId,
    title: NEW_CONVERSATION_TITLE,
  });
}

export async function deleteConversation(sessionId: string) {
  await memory.deleteThread(sessionId);
}

export async function recallMessages(sessionId: string, userId: string) {
  const { messages } = await memory.recall({
    threadId: sessionId,
    resourceId: userId,
    perPage: false,
  });
  return messages;
}

async function saveMessage(
  role: 'user' | 'assistant',
  sessionId: string,
  userId: string,
  text: string,
) {
  const id = crypto.randomUUID();
  await memory.saveMessages({
    messages: [
      {
        id,
        role,
        createdAt: new Date(),
        threadId: sessionId,
        resourceId: userId,
        content: { format: 2, parts: [{ type: 'text', text }], content: text },
      },
    ],
  });
  return id;
}

export async function persistUserMessage(
  sessionId: string,
  userId: string,
  text: string,
) {
  await saveMessage('user', sessionId, userId, text);
}

export async function persistAssistantMessage(
  sessionId: string,
  userId: string,
  text: string,
) {
  return saveMessage('assistant', sessionId, userId, text);
}

export async function generateThreadTitle(sessionId: string, query: string) {
  const thread = await memory.getThreadById({ threadId: sessionId });
  if (!isFirstTurn(thread?.title)) return;
  await memory.updateThread({
    id: sessionId,
    title: query.slice(0, 80),
    metadata: thread?.metadata ?? {},
  });
}

export async function getConversationUnchecked(sessionId: string) {
  return memory.getThreadById({ threadId: sessionId });
}

export async function listConversations(userId: string) {
  const { threads } = await memory.listThreads({
    filter: { resourceId: userId },
    perPage: false,
  });
  return threads;
}

export async function listConversationsForUser(userId: string) {
  const { threads } = await memory.listThreads({
    filter: { resourceId: userId },
    orderBy: { field: 'updatedAt', direction: 'DESC' },
    perPage: false,
  });
  return threads;
}

export async function setThreadFolder(
  thread: Conversation,
  folderId: string | null,
) {
  return memory.updateThread({
    id: thread.id,
    title: thread.title ?? NEW_CONVERSATION_TITLE,
    metadata: { ...thread.metadata, folderId },
  });
}
