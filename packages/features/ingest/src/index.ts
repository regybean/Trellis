export const name = 'ingest';

export { DocumentsPage } from './components/documents-page';
export {
  clearIngestPersistedCache,
  TRPCProvider as IngestTRPCProvider,
} from './trpc/react';
