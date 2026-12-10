import { DocumentsPage as IngestDocumentsPage } from '@acme/ingest';

export default function DocumentsRoute() {
  return (
    <div className="bg-background min-h-screen flex-grow space-y-6 p-5">
      <h1 className="font-serif text-4xl font-semibold tracking-tight">
        Documents
      </h1>
      <IngestDocumentsPage />
    </div>
  );
}
