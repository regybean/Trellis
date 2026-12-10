'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-toastify';

import { usePersistedQueryOptions, useTRPC } from '../trpc/react';

export function useDataSources() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const persisted = usePersistedQueryOptions();

  const dataSourcesQuery = useQuery(
    trpc.dataSources.list.queryOptions(undefined, persisted),
  );

  const limitsQuery = useQuery(trpc.dataSources.limits.queryOptions());

  const create = useMutation(
    trpc.dataSources.create.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries(trpc.dataSources.list.pathFilter());
      },
      onError: (error) => toast.error(error.message),
    }),
  );

  const remove = useMutation(
    trpc.dataSources.delete.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries(trpc.dataSources.list.pathFilter());
        void queryClient.invalidateQueries(trpc.documents.list.pathFilter());
        toast.success('Data source deleted');
      },
      onError: (error) => toast.error(error.message),
    }),
  );

  return {
    dataSources: dataSourcesQuery.data ?? [],
    isLoading: dataSourcesQuery.isLoading,
    maxDataSourcesPerUser: limitsQuery.data?.maxDataSourcesPerUser,
    maxDocumentsPerDataSource: limitsQuery.data?.maxDocumentsPerDataSource,
    createDataSource: (name: string) =>
      create.mutateAsync({ id: crypto.randomUUID(), name }),
    isCreating: create.isPending,
    deleteDataSource: (id: string) => remove.mutate({ id }),
    isDeleting: remove.isPending,
  };
}
