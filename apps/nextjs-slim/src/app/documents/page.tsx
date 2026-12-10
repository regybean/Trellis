'use client';

import { DocumentsPage as IngestDocumentsPage } from '@acme/ingest';

function DocumentsPage() {
  return (
    <div className="bg-background min-h-screen flex-grow space-y-6 p-5">
      <h1 className="text-2xl font-semibold">Documents</h1>
      <IngestDocumentsPage />
    </div>
  );
}
export default DocumentsPage;
