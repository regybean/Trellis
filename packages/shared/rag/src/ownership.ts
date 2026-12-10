import { memory } from './memory';

export interface OwnedThread {
  id: string;
  resourceId: string;
  title?: string;
  createdAt: Date;
  updatedAt: Date;
  metadata?: Record<string, unknown>;
}

export class ThreadOwnershipError extends Error {
  readonly threadId: string;
  constructor(threadId: string) {
    super(`Thread ${threadId} is owned by another user`);
    this.name = 'ThreadOwnershipError';
    this.threadId = threadId;
  }
}

function toOwnedThread(
  thread: NonNullable<Awaited<ReturnType<typeof memory.getThreadById>>>,
): OwnedThread {
  return {
    id: thread.id,
    resourceId: thread.resourceId,
    title: thread.title,
    createdAt: thread.createdAt,
    updatedAt: thread.updatedAt,
    metadata: thread.metadata,
  };
}

export async function assertThreadOwned(
  threadId: string,
  userId: string,
): Promise<OwnedThread | null> {
  const thread = await memory.getThreadById({ threadId });
  if (!thread) return null;
  if (thread.resourceId !== userId) throw new ThreadOwnershipError(threadId);
  return toOwnedThread(thread);
}
