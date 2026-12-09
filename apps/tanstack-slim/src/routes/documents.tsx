import { createFileRoute } from '@tanstack/react-router';

import { DocumentsPage } from '@acme/ingest';

export const Route = createFileRoute('/documents')({
  component: DocumentsRoute,
});

function DocumentsRoute() {
  return (
    <div className="min-h-full flex-grow space-y-6 p-5">
      <h1 className="font-mono text-2xl font-semibold">documents</h1>
      <DocumentsPage />
    </div>
  );
}
