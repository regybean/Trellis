import { act, renderHook, screen, waitFor } from '@testing-library/react';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import type { SelectConversationSummary } from '../../../../api/schemas/chat-schema';
import type { SelectFolder } from '../../../../api/schemas/folder-schema';
import { useConversations } from '../../../../hooks/use-conversations';
import { Providers, trpcMsw } from '../../setup';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const conv = (sessionId: string, title: string): SelectConversationSummary => ({
  sessionId,
  title,
  updatedAt: new Date(),
  folderId: null,
});

const folder = (id: string, name: string): SelectFolder => ({
  id,
  name,
  userId: 'user_test',
  createdAt: new Date(),
});

const renderUseConversations = () =>
  renderHook(() => useConversations(), { wrapper: Providers });

const ERROR_TOAST = 'Service currently unavailable. Please try again later.';

describe('useConversations – reads', () => {
  it('returns empty arrays before data loads', async () => {
    server.use(
      trpcMsw.chat.list.query(() => []),
      trpcMsw.chat.folders.list.query(() => []),
    );

    const { result } = renderUseConversations();

    expect(result.current.conversations).toEqual([]);
    expect(result.current.folders).toEqual([]);

    await waitFor(() => expect(result.current.isLoading).toBe(false));
  });

  it('exposes loaded conversations and folders', async () => {
    const c1 = conv(crypto.randomUUID(), 'First chat');
    const f1 = folder(crypto.randomUUID(), 'My folder');
    server.use(
      trpcMsw.chat.list.query(() => [c1]),
      trpcMsw.chat.folders.list.query(() => [f1]),
    );

    const { result } = renderUseConversations();

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.conversations).toContainEqual(
      expect.objectContaining({ title: 'First chat' }),
    );
    expect(result.current.folders).toContainEqual(
      expect.objectContaining({ name: 'My folder' }),
    );
  });
});

describe('useConversations – deleteConversation', () => {
  it('removes conversation optimistically before server responds', async () => {
    const id = crypto.randomUUID();
    const c1 = conv(id, 'To delete');
    const c2 = conv(crypto.randomUUID(), 'Keeper');
    let listCalls = 0;
    server.use(
      trpcMsw.chat.list.query(() => {
        listCalls += 1;
        return listCalls === 1 ? [c1, c2] : [c2];
      }),
      trpcMsw.chat.folders.list.query(() => []),
      trpcMsw.chat.delete.mutation(() => ({
        sessionId: id,
        userId: 'user_test',
        createdAt: new Date(),
      })),
    );

    const { result } = renderUseConversations();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.conversations).toHaveLength(2);

    act(() => result.current.deleteConversation(id));

    await waitFor(() =>
      expect(
        result.current.conversations.find((c) => c.sessionId === id),
      ).toBeUndefined(),
    );
  });

  it('rolls the list back to its pre-mutation contents and toasts the error', async () => {
    const id = crypto.randomUUID();
    const c1 = conv(id, 'Resilient');
    const c2 = conv(crypto.randomUUID(), 'Keeper');
    let listCalls = 0;
    server.use(
      trpcMsw.chat.list.query(async () => {
        listCalls += 1;
        if (listCalls > 1)
          await new Promise(() => {
            // Never responds: the rollback is the only restoration.
          });
        return [c1, c2];
      }),
      trpcMsw.chat.folders.list.query(() => []),
      trpcMsw.chat.delete.mutation(() => {
        throw new Error('INTERNAL_SERVER_ERROR');
      }),
    );

    const { result } = renderUseConversations();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    const before = result.current.conversations;
    expect(before).toHaveLength(2);

    act(() => result.current.deleteConversation(id));

    expect(await screen.findByText(ERROR_TOAST)).toBeDefined();
    expect(result.current.conversations).toEqual(before);
  });
});

describe('useConversations – setFolder', () => {
  it('patches folderId in the cache optimistically', async () => {
    const sid = crypto.randomUUID();
    const fid = crypto.randomUUID();
    const c1 = conv(sid, 'Chat to move');
    let listCalls = 0;
    server.use(
      trpcMsw.chat.list.query(() => {
        listCalls += 1;
        return listCalls === 1 ? [c1] : [{ ...c1, folderId: fid }];
      }),
      trpcMsw.chat.folders.list.query(() => []),
      trpcMsw.chat.setFolder.mutation(() => ({
        sessionId: sid,
        folderId: fid,
      })),
    );

    const { result } = renderUseConversations();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.setFolder(sid, fid));

    await waitFor(() => {
      const c = result.current.conversations.find((x) => x.sessionId === sid);
      expect(c?.folderId).toBe(fid);
    });
  });

  it('rolls back folderId when setFolder errors', async () => {
    const sid = crypto.randomUUID();
    const c1 = conv(sid, 'Chat');
    server.use(
      trpcMsw.chat.list.query(() => [c1]),
      trpcMsw.chat.folders.list.query(() => []),
      trpcMsw.chat.setFolder.mutation(() => {
        throw new Error('NOT_FOUND');
      }),
    );

    const { result } = renderUseConversations();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.setFolder(sid, crypto.randomUUID()));

    await waitFor(() => {
      const c = result.current.conversations.find((x) => x.sessionId === sid);
      expect(c?.folderId).toBeNull();
    });
  });
});

describe('useConversations – createFolder', () => {
  it('appends folder optimistically before server responds', async () => {
    let folderCalls = 0;
    const newFolderId = crypto.randomUUID();
    server.use(
      trpcMsw.chat.list.query(() => []),
      trpcMsw.chat.folders.list.query(() => {
        folderCalls += 1;
        return folderCalls === 1 ? [] : [folder(newFolderId, 'New folder')];
      }),
      trpcMsw.chat.folders.create.mutation(({ input }) =>
        folder(input.id, input.name),
      ),
    );

    const { result } = renderUseConversations();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.createFolder('New folder'));

    await waitFor(() =>
      expect(
        result.current.folders.find((f) => f.name === 'New folder'),
      ).toBeDefined(),
    );
  });

  it('reconciles the client-minted id to one row when the server settles', async () => {
    const stored: SelectFolder[] = [];
    server.use(
      trpcMsw.chat.list.query(() => []),
      trpcMsw.chat.folders.list.query(() => [...stored]),
      trpcMsw.chat.folders.create.mutation(({ input }) => {
        const row = folder(input.id, input.name);
        stored.push(row);
        return row;
      }),
    );

    const { result } = renderUseConversations();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.createFolder('Reconciled'));

    await waitFor(() => expect(stored).toHaveLength(1));
    await waitFor(() =>
      expect(result.current.folders).toEqual([
        expect.objectContaining({ name: 'Reconciled', userId: 'user_test' }),
      ]),
    );
  });

  it('rolls back when createFolder errors', async () => {
    server.use(
      trpcMsw.chat.list.query(() => []),
      trpcMsw.chat.folders.list.query(() => []),
      trpcMsw.chat.folders.create.mutation(() => {
        throw new Error('INTERNAL_SERVER_ERROR');
      }),
    );

    const { result } = renderUseConversations();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.createFolder('Broken folder'));

    await waitFor(() =>
      expect(
        result.current.folders.find((f) => f.name === 'Broken folder'),
      ).toBeUndefined(),
    );
  });
});

describe('useConversations – deleteFolder', () => {
  it('removes folder optimistically', async () => {
    const fid = crypto.randomUUID();
    const f1 = folder(fid, 'Doomed folder');
    let folderCalls = 0;
    server.use(
      trpcMsw.chat.list.query(() => []),
      trpcMsw.chat.folders.list.query(() => {
        folderCalls += 1;
        return folderCalls === 1 ? [f1] : [];
      }),
      trpcMsw.chat.folders.delete.mutation(() => ({ id: fid })),
    );

    const { result } = renderUseConversations();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.folders).toHaveLength(1);

    act(() => result.current.deleteFolder(fid));

    await waitFor(() =>
      expect(result.current.folders.find((f) => f.id === fid)).toBeUndefined(),
    );
  });

  it('rolls back when deleteFolder errors', async () => {
    const fid = crypto.randomUUID();
    const f1 = folder(fid, 'Survivor');
    server.use(
      trpcMsw.chat.list.query(() => []),
      trpcMsw.chat.folders.list.query(() => [f1]),
      trpcMsw.chat.folders.delete.mutation(() => {
        throw new Error('INTERNAL_SERVER_ERROR');
      }),
    );

    const { result } = renderUseConversations();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.deleteFolder(fid));

    await waitFor(() =>
      expect(result.current.folders.find((f) => f.id === fid)).toBeDefined(),
    );
  });
});
