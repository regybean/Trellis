'use client';

import { useState } from 'react';

import { headroomFor } from '../lib/data-source-validation';
import { deriveSummary } from './ingest-progress-reducer';
import { useIngestUpload } from './ingest-upload-context';
import { useDataSources } from './use-data-sources';
import { useDocuments } from './use-documents';

export interface DataSourceSummary {
  id: string;
  name: string;
  documentCount: number;
  hasUploadInFlight: boolean;
}

export type DocumentRow = ReturnType<typeof useDocuments>['documents'][number];

const isTerminal = (stage: string) => stage === 'done' || stage === 'failed';

export function useDocumentsPage() {
  const {
    dataSources,
    isLoading,
    maxDataSourcesPerUser,
    maxDocumentsPerDataSource,
    createDataSource,
    isCreating,
    deleteDataSource,
    isDeleting,
  } = useDataSources();
  const {
    documents,
    deleteDocument,
    isDeleting: isDeletingDocument,
  } = useDocuments();
  const { files } = useIngestUpload();
  const [requestedId, setRequestedId] = useState<string | null>(null);

  const documentCounts = new Map<string, number>();
  for (const doc of documents) {
    documentCounts.set(
      doc.dataSourceId,
      (documentCounts.get(doc.dataSourceId) ?? 0) + 1,
    );
  }

  const destinationsInFlight = new Set(
    files.filter((f) => !isTerminal(f.stage)).map((f) => f.dataSourceId),
  );

  const sources: DataSourceSummary[] = dataSources.map((source) => ({
    id: source.id,
    name: source.name,
    documentCount: documentCounts.get(source.id) ?? 0,
    hasUploadInFlight: destinationsInFlight.has(source.id),
  }));

  const selected = sources.find((source) => source.id === requestedId) ?? null;

  const uploadsInView = selected
    ? files.filter((file) => file.dataSourceId === selected.id)
    : [];

  return {
    sources,
    isLoading,
    selected,
    select: setRequestedId,
    totalDocumentCount: documents.length,
    documentsInView: selected
      ? documents.filter((doc) => doc.dataSourceId === selected.id)
      : documents,
    deleteDocument,
    isDeletingDocument,
    uploadsInView,
    uploadsSummary: deriveSummary(uploadsInView),
    maxDataSourcesPerUser,
    atDataSourceCap:
      maxDataSourcesPerUser !== undefined &&
      sources.length >= maxDataSourcesPerUser,
    headroom: (dataSourceId: string) =>
      headroomFor({
        documentCount: documentCounts.get(dataSourceId) ?? 0,
        cap: maxDocumentsPerDataSource,
      }),
    maxDocumentsPerDataSource,
    createDataSource: async (name: string) => {
      try {
        return await createDataSource(name);
      } catch {
        return;
      }
    },
    isCreating,
    deleteDataSource,
    isDeleting,
  };
}
