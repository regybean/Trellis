'use client';

import { useState } from 'react';
import { Database } from 'lucide-react';

import { Button } from '@acme/ui';

import type { DataSourceSummary } from '../hooks/use-documents-page';
import { IngestUploadProvider } from '../hooks/ingest-upload-context';
import { useDocumentsPage } from '../hooks/use-documents-page';
import { DataSourceRail } from './data-source-rail';
import { DeleteDataSourceDialog } from './delete-data-source-dialog';
import { DocumentsList } from './documents-list';
import { IngestProgressView } from './ingest-progress';
import { UploadDocumentsDialog } from './upload-documents-dialog';

export function DocumentsPage() {
  return (
    <IngestUploadProvider>
      <DocumentsExplorer />
    </IngestUploadProvider>
  );
}

function DocumentsExplorer() {
  const page = useDocumentsPage();
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const pendingDelete =
    page.sources.find((source) => source.id === pendingDeleteId) ?? null;

  const requestDelete = (source: DataSourceSummary) => {
    if (source.documentCount === 0) {
      page.deleteDataSource(source.id);
      return;
    }
    setPendingDeleteId(source.id);
  };

  const hasNoSources = !page.isLoading && page.sources.length === 0;

  return (
    <div className="flex gap-6">
      <DataSourceRail
        sources={page.sources}
        selectedId={page.selected?.id ?? null}
        onSelect={page.select}
        totalDocumentCount={page.totalDocumentCount}
        maxDataSourcesPerUser={page.maxDataSourcesPerUser}
        atCap={page.atDataSourceCap}
        onCreate={page.createDataSource}
        isCreating={page.isCreating}
        onDelete={requestDelete}
      />

      <div className="min-w-0 flex-1 space-y-4">
        {hasNoSources ? (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <Database className="text-muted-foreground h-8 w-8" />
            <h3 className="text-lg font-medium">No data sources yet</h3>
            <p className="text-muted-foreground max-w-md text-sm">
              A data source is a private collection of your documents. The
              assistant searches only the data sources you pick for a message,
              so keeping work and personal files apart keeps them apart in
              answers too.
            </p>
            <Button onClick={() => setIsUploadOpen(true)}>
              Upload documents
            </Button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-medium">
                {page.selected?.name ?? 'All documents'}
              </h2>
              <Button onClick={() => setIsUploadOpen(true)}>
                Upload documents
              </Button>
            </div>

            <IngestProgressView
              files={page.uploadsInView}
              summary={page.uploadsSummary}
            />

            <div className="space-y-2">
              <p className="text-muted-foreground text-xs font-medium uppercase">
                Documents
              </p>
              <DocumentsList
                documents={page.documentsInView}
                isLoading={page.isLoading}
                isRollUp={page.selected === null}
                onDelete={page.deleteDocument}
                isDeleting={page.isDeletingDocument}
                onRequestUpload={() => setIsUploadOpen(true)}
              />
            </div>
          </>
        )}
      </div>

      {isUploadOpen && (
        <UploadDocumentsDialog
          destination={page.selected}
          sources={page.sources}
          headroom={page.headroom}
          maxDocumentsPerDataSource={page.maxDocumentsPerDataSource}
          atSourceCap={page.atDataSourceCap}
          onCreateDataSource={page.createDataSource}
          onUploaded={page.select}
          onClose={() => setIsUploadOpen(false)}
        />
      )}

      {pendingDelete && (
        <DeleteDataSourceDialog
          source={pendingDelete}
          onConfirm={page.deleteDataSource}
          onClose={() => setPendingDeleteId(null)}
          isDeleting={page.isDeleting}
        />
      )}
    </div>
  );
}
