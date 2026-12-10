'use client';

import { useMutation, useQuery } from '@tanstack/react-query';

import { useOptimisticMutationOptions } from '@acme/hooks';

import type { SelectFolder } from '../api/schemas/folder-schema';
import { usePersistedQueryOptions, useTRPC } from '../trpc/react';

export function useConversations() {
  const trpc = useTRPC();
  const persisted = usePersistedQueryOptions();

  const conversationsQuery = useQuery(
    trpc.chat.list.queryOptions(undefined, persisted),
  );
  const foldersQuery = useQuery(trpc.chat.folders.list.queryOptions());

  const listKey = trpc.chat.list.queryKey();
  const foldersKey = trpc.chat.folders.list.queryKey();

  const setFolderMutation = useMutation(
    trpc.chat.setFolder.mutationOptions(
      useOptimisticMutationOptions(
        listKey,
        (conversations, { sessionId, folderId }) =>
          conversations?.map((c) =>
            c.sessionId === sessionId ? { ...c, folderId } : c,
          ),
      ),
    ),
  );

  const deleteConversationMutation = useMutation(
    trpc.chat.delete.mutationOptions(
      useOptimisticMutationOptions(listKey, (conversations, { sessionId }) =>
        conversations?.filter((c) => c.sessionId !== sessionId),
      ),
    ),
  );

  const createFolderMutation = useMutation(
    trpc.chat.folders.create.mutationOptions(
      useOptimisticMutationOptions(foldersKey, (folders, { id, name }) => {
        const optimistic: SelectFolder = {
          id,
          name,
          userId: '',
          createdAt: new Date(),
        };
        return [...(folders ?? []), optimistic];
      }),
    ),
  );

  const deleteFolderMutation = useMutation(
    trpc.chat.folders.delete.mutationOptions(
      useOptimisticMutationOptions(foldersKey, (folders, { id }) =>
        folders?.filter((f) => f.id !== id),
      ),
    ),
  );

  return {
    conversations: conversationsQuery.data ?? [],
    folders: foldersQuery.data ?? [],
    isLoading: conversationsQuery.isLoading,
    setFolder: (sessionId: string, folderId: string | null) =>
      setFolderMutation.mutate({ sessionId, folderId }),
    deleteConversation: (sessionId: string) =>
      deleteConversationMutation.mutate({ sessionId }),
    createFolder: (name: string) =>
      createFolderMutation.mutate({ id: crypto.randomUUID(), name }),
    deleteFolder: (id: string) => deleteFolderMutation.mutate({ id }),
  };
}
