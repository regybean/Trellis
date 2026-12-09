import { renderHook, waitFor } from '@testing-library/react';
import { createStore, keys } from 'idb-keyval';
import { delay } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import type { SelectConversationSummary } from '../../../../api/schemas/chat-schema';
import type { SelectMessageSchema } from '../../../../api/schemas/message-schema';
import { useChat } from '../../../../hooks/use-chat';
import { useConversations } from '../../../../hooks/use-conversations';
import { ScopedProviders, trpcMsw } from '../../setup';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const chatStore = () => createStore('rq-chat', 'cache');
const persisted = async () => keys(chatStore());
const SCOPE = 'user-1';

const offlineEndpoint = (name: string) => () => {
  throw new Error(`${name} unreachable — offline`);
};

describe('chat offline read — Conversation History (chat.list)', () => {
  it('restores the Conversation list from the persisted cache with no network', async () => {
    const c1: SelectConversationSummary = {
      sessionId: crypto.randomUUID(),
      title: 'Persisted chat',
      updatedAt: new Date('2020-01-01T00:00:00.000Z'),
      folderId: null,
    };

    server.use(
      trpcMsw.chat.list.query(() => [c1]),
      trpcMsw.chat.folders.list.query(() => []),
    );
    const warm = renderHook(() => useConversations(), {
      wrapper: ScopedProviders(SCOPE),
    });
    await waitFor(() =>
      expect(warm.result.current.conversations).toHaveLength(1),
    );
    await waitFor(async () => expect(await persisted()).not.toHaveLength(0));
    warm.unmount();

    server.resetHandlers(
      trpcMsw.chat.list.query(offlineEndpoint('chat.list')),
      trpcMsw.chat.folders.list.query(() => []),
    );
    const cold = renderHook(() => useConversations(), {
      wrapper: ScopedProviders(SCOPE),
    });

    await waitFor(() =>
      expect(cold.result.current.conversations).toContainEqual(
        expect.objectContaining({ title: 'Persisted chat' }),
      ),
    );
  });
});

describe('chat offline read — history shows before Folders resolve', () => {
  it('renders the persisted Conversation list without waiting on chat.folders.list', async () => {
    const c1: SelectConversationSummary = {
      sessionId: crypto.randomUUID(),
      title: 'Persisted chat',
      updatedAt: new Date('2020-01-01T00:00:00.000Z'),
      folderId: null,
    };

    server.use(
      trpcMsw.chat.list.query(() => [c1]),
      trpcMsw.chat.folders.list.query(() => []),
    );
    const warm = renderHook(() => useConversations(), {
      wrapper: ScopedProviders(SCOPE),
    });
    await waitFor(() =>
      expect(warm.result.current.conversations).toHaveLength(1),
    );
    await waitFor(async () => expect(await persisted()).not.toHaveLength(0));
    warm.unmount();

    server.resetHandlers(
      trpcMsw.chat.list.query(offlineEndpoint('chat.list')),
      trpcMsw.chat.folders.list.query(async () => {
        await delay('infinite');
        return [];
      }),
    );
    const cold = renderHook(() => useConversations(), {
      wrapper: ScopedProviders(SCOPE),
    });

    await waitFor(() =>
      expect(cold.result.current.conversations).toContainEqual(
        expect.objectContaining({ title: 'Persisted chat' }),
      ),
    );
    expect(cold.result.current.isLoading).toBe(false);
  });
});

describe('chat revalidates a RECENT persisted snapshot on mount (stale-while-revalidate)', () => {
  it('refetches chat.list on mount even when the persisted list is seconds old', async () => {
    const existing: SelectConversationSummary = {
      sessionId: crypto.randomUUID(),
      title: 'Existing chat',
      updatedAt: new Date('2020-01-01T00:00:00.000Z'),
      folderId: null,
    };
    const justCreated: SelectConversationSummary = {
      sessionId: crypto.randomUUID(),
      title: 'Just created',
      updatedAt: new Date('2020-01-02T00:00:00.000Z'),
      folderId: null,
    };

    server.use(
      trpcMsw.chat.list.query(() => [existing]),
      trpcMsw.chat.folders.list.query(() => []),
    );
    const warm = renderHook(() => useConversations(), {
      wrapper: ScopedProviders(SCOPE),
    });
    await waitFor(() =>
      expect(warm.result.current.conversations).toHaveLength(1),
    );
    await waitFor(async () => expect(await persisted()).not.toHaveLength(0));
    warm.unmount();

    server.resetHandlers(
      trpcMsw.chat.list.query(() => [justCreated, existing]),
      trpcMsw.chat.folders.list.query(() => []),
    );
    const cold = renderHook(() => useConversations(), {
      wrapper: ScopedProviders(SCOPE),
    });

    await waitFor(() =>
      expect(cold.result.current.conversations).toContainEqual(
        expect.objectContaining({ title: 'Just created' }),
      ),
    );
  });

  it('refetches chat.get on mount even when the persisted Messages are seconds old', async () => {
    const sessionId = crypto.randomUUID();
    const settled: SelectMessageSchema[] = [
      {
        id: crypto.randomUUID(),
        sessionId,
        role: 'user',
        text: 'what did we decide?',
        timestamp: new Date('2020-01-01T00:00:00.000Z'),
      },
      {
        id: crypto.randomUUID(),
        sessionId,
        role: 'assistant',
        text: 'we decided to persist the cache',
        timestamp: new Date('2020-01-01T00:00:01.000Z'),
      },
    ];

    server.use(
      trpcMsw.chat.get.query(() => []),
      trpcMsw.chat.inflightTurn.query(() => ({ turnId: null })),
    );
    const warm = renderHook(() => useChat(sessionId), {
      wrapper: ScopedProviders(SCOPE),
    });
    await waitFor(() =>
      expect(warm.result.current.isHistoryLoading).toBe(false),
    );
    await waitFor(async () => expect(await persisted()).not.toHaveLength(0));
    warm.unmount();

    server.resetHandlers(
      trpcMsw.chat.get.query(() => settled),
      trpcMsw.chat.inflightTurn.query(() => ({ turnId: null })),
    );
    const cold = renderHook(() => useChat(sessionId), {
      wrapper: ScopedProviders(SCOPE),
    });

    await waitFor(() =>
      expect(
        cold.result.current.messages.some(
          (m) => m.text === 'we decided to persist the cache',
        ),
      ).toBe(true),
    );
  });
});

describe('chat offline read — a Conversation’s Messages (chat.get)', () => {
  it('restores the Messages from the persisted cache with no network', async () => {
    const sessionId = crypto.randomUUID();
    const messages: SelectMessageSchema[] = [
      {
        id: crypto.randomUUID(),
        sessionId,
        role: 'user',
        text: 'what did we decide?',
        timestamp: new Date('2020-01-01T00:00:00.000Z'),
      },
      {
        id: crypto.randomUUID(),
        sessionId,
        role: 'assistant',
        text: 'we decided to persist the cache',
        timestamp: new Date('2020-01-01T00:00:01.000Z'),
      },
    ];

    server.use(
      trpcMsw.chat.get.query(() => messages),
      trpcMsw.chat.inflightTurn.query(() => ({ turnId: null })),
    );
    const warm = renderHook(() => useChat(sessionId), {
      wrapper: ScopedProviders(SCOPE),
    });
    await waitFor(() =>
      expect(
        warm.result.current.messages.some(
          (m) => m.text === 'we decided to persist the cache',
        ),
      ).toBe(true),
    );
    await waitFor(async () => expect(await persisted()).not.toHaveLength(0));
    warm.unmount();

    server.resetHandlers(
      trpcMsw.chat.get.query(offlineEndpoint('chat.get')),
      trpcMsw.chat.inflightTurn.query(() => ({ turnId: null })),
    );
    const cold = renderHook(() => useChat(sessionId), {
      wrapper: ScopedProviders(SCOPE),
    });

    await waitFor(() =>
      expect(
        cold.result.current.messages.some(
          (m) => m.text === 'we decided to persist the cache',
        ),
      ).toBe(true),
    );
  });
});
