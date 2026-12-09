import { nsKey } from '@acme/redis';

export const chatStreamKey = (conversationId: string) =>
  nsKey('chat', 'stream', conversationId);

export const chatInflightKey = (conversationId: string) =>
  nsKey('chat', 'inflight', conversationId);

export const chatAbortKey = (conversationId: string) =>
  nsKey('chat', 'abort', conversationId);

export const chatRefundedKey = (turnId: string) =>
  nsKey('chat', 'refunded', turnId);
