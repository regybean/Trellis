'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-toastify';

import { usePersistedQueryOptions, useTRPC } from '../trpc/react';

export function useDocuments() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const persisted = usePersistedQueryOptions();

  const documentsQuery = useQuery(
    trpc.documents.list.queryOptions({}, persisted),
  );

  const deleteDocument = useMutation(
    trpc.documents.delete.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries(trpc.documents.list.pathFilter());
        toast.success('Document deleted');
      },
      onError: () => toast.error('Failed to delete document'),
    }),
  );

  return {
    documents: documentsQuery.data ?? [],
    isLoading: documentsQuery.isLoading,
    deleteDocument: (dataSourceId: string, filename: string) =>
      deleteDocument.mutate({ dataSourceId, filename }),
    isDeleting: deleteDocument.isPending,
  };
}
