import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-toastify';

import type {
  RecordedSource,
  RecordedSources,
} from '../api/schemas/message-source-schema';
import { usePersistedQueryOptions, useTRPC } from '../trpc/react';

export interface SourceRow {
  id: string;
  name: string;
  documentCount: number | undefined;
}

export function useSourceSelection(conversationId: string) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const persisted = usePersistedQueryOptions();

  const sourcesQuery = useQuery(
    trpc.chat.dataSources.list.queryOptions(undefined, persisted),
  );

  const countsQuery = useQuery(
    trpc.chat.dataSources.documentCounts.queryOptions(),
  );

  const recordsQuery = useQuery(
    trpc.chat.dataSources.records.queryOptions({ conversationId }),
  );

  const [edited, setEdited] = useState<RecordedSources | null>(null);

  const restored = recordsQuery.data?.at(-1)?.sources ?? [];
  const chosen = edited ?? restored;

  const owned = sourcesQuery.data;

  const counts = new Map(
    (countsQuery.data ?? []).map((row) => [
      row.dataSourceId,
      row.documentCount,
    ]),
  );
  const documentCount = (id: string) =>
    countsQuery.isSuccess ? (counts.get(id) ?? 0) : undefined;

  const selected = owned
    ? chosen.filter((source) => owned.some(({ id }) => id === source.id))
    : chosen;

  const isSelected = (id: string) =>
    selected.some((source) => source.id === id);

  const toggle = ({ id, name }: RecordedSource) => {
    setEdited(
      isSelected(id)
        ? selected.filter((source) => source.id !== id)
        : [...selected, { id, name }],
    );
  };

  const selectAll = () => {
    setEdited((owned ?? []).map(({ id, name }) => ({ id, name })));
  };

  const clear = () => setEdited([]);

  const create = useMutation(
    trpc.chat.dataSources.create.mutationOptions({
      onSuccess: (created) => {
        void queryClient.invalidateQueries(
          trpc.chat.dataSources.list.pathFilter(),
        );
        toggle(created);
      },
      onError: (error) => toast.error(error.message),
    }),
  );

  return {
    sources: (owned ?? []).map<SourceRow>(({ id, name }) => ({
      id,
      name,
      documentCount: documentCount(id),
    })),
    selected,
    selectedIds: selected.map((source) => source.id),
    isSelected,
    isEmptyScope: selected.length === 0,
    hasNoSources: sourcesQuery.isSuccess && (owned?.length ?? 0) === 0,
    isLoadingSources: sourcesQuery.isPending,
    toggle,
    selectAll,
    clear,
    createSource: (name: string) =>
      create.mutateAsync({ id: crypto.randomUUID(), name }),
    isCreating: create.isPending,
    sourcesForMessage: (messageId: string) =>
      recordsQuery.data?.find((record) => record.messageId === messageId)
        ?.sources,
  };
}
