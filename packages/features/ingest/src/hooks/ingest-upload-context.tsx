'use client';

import type { ReactNode } from 'react';
import { createContext, useContext } from 'react';

import { useDocumentUpload } from './use-document-upload';

const IngestUploadContext = createContext<ReturnType<
  typeof useDocumentUpload
> | null>(null);

export function IngestUploadProvider({ children }: { children: ReactNode }) {
  const value = useDocumentUpload();
  return (
    <IngestUploadContext.Provider value={value}>
      {children}
    </IngestUploadContext.Provider>
  );
}

export function useIngestUpload() {
  const context = useContext(IngestUploadContext);
  if (!context) {
    throw new Error(
      'useIngestUpload must be used within <IngestUploadProvider>',
    );
  }
  return context;
}
