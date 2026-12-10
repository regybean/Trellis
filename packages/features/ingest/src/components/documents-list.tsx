'use client';

import { Trash2 } from 'lucide-react';

import { Button } from '@acme/ui';

import type { DocumentRow } from '../hooks/use-documents-page';

export function DocumentsList({
  documents,
  isLoading,
  isRollUp,
  onDelete,
  isDeleting,
  onRequestUpload,
}: {
  documents: DocumentRow[];
  isLoading: boolean;
  isRollUp: boolean;
  onDelete: (dataSourceId: string, filename: string) => void;
  isDeleting: boolean;
  onRequestUpload?: () => void;
}) {
  if (isLoading) {
    return <p className="text-muted-foreground text-sm">Loading documents…</p>;
  }

  if (documents.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        No documents uploaded yet.{' '}
        {onRequestUpload && (
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0 align-baseline"
            onClick={onRequestUpload}
          >
            Upload documents
          </Button>
        )}
      </p>
    );
  }

  return (
    <ul className="divide-border divide-y">
      {documents.map((doc) => (
        <li
          key={`${doc.dataSourceId}:${doc.filename}`}
          className="group flex items-center justify-between py-2"
        >
          <div>
            <p className="text-sm font-medium">{doc.filename}</p>
            <p className="text-muted-foreground text-xs">
              {isRollUp ? `${doc.dataSourceName} · ` : null}
              {doc.count} chunks
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            disabled={isDeleting}
            className="opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
            onClick={() => onDelete(doc.dataSourceId, doc.filename)}
          >
            <Trash2 className="h-4 w-4" />
            <span className="sr-only">
              Delete {doc.filename} from {doc.dataSourceName}
            </span>
          </Button>
        </li>
      ))}
    </ul>
  );
}
