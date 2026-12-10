import { render, screen, waitFor } from '@testing-library/react';
import { createStore, keys } from 'idb-keyval';
import { delay } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import type { DocumentSummary } from '@acme/rag/server';

import { DocumentsList } from '../../../../components/documents-list';
import { useDocuments } from '../../../../hooks/use-documents';
import { clearIngestPersistedCache } from '../../../../trpc/react';
import { ScopedProviders, trpcMsw } from '../../setup';

function DocumentsPane() {
  const { documents, isLoading, deleteDocument, isDeleting } = useDocuments();
  return (
    <DocumentsList
      documents={documents}
      isLoading={isLoading}
      isRollUp
      onDelete={deleteDocument}
      isDeleting={isDeleting}
    />
  );
}

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const ingestStore = () => createStore('rq-ingest', 'cache');
const persisted = async () => keys(ingestStore());
const SCOPE = 'user-1';

type PersistedRow = DocumentSummary & { dataSourceName: string };

const doc = (filename: string, count: number): PersistedRow => ({
  dataSourceId: '11111111-1111-4111-8111-111111111111',
  dataSourceName: 'Work notes',
  filename,
  count,
  uploadTimestamp: Date.UTC(2020, 0, 1),
});

const offline = () => {
  throw new Error('documents.list unreachable — offline');
};

const neverResolves = async (): Promise<PersistedRow[]> => {
  await delay('infinite');
  return [];
};

async function primeCache(filename: string, scopeKey = SCOPE) {
  const warm = render(<DocumentsPane />, {
    wrapper: ScopedProviders(scopeKey),
  });
  await screen.findByText(filename);
  await waitFor(async () => expect(await persisted()).not.toHaveLength(0));
  warm.unmount();
}

describe('ingest offline read — the Documents pane (documents.list)', () => {
  it('paints the persisted Documents on a cold open with no network', async () => {
    server.use(trpcMsw.documents.list.query(() => [doc('handbook.pdf', 12)]));
    await primeCache('handbook.pdf');

    server.resetHandlers(trpcMsw.documents.list.query(offline));
    render(<DocumentsPane />, { wrapper: ScopedProviders(SCOPE) });

    expect(await screen.findByText('handbook.pdf')).toBeInTheDocument();
    expect(
      await screen.findByText('Work notes · 12 chunks'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Loading documents…')).not.toBeInTheDocument();
  });

  it('revalidates a seconds-old snapshot so a just-uploaded Document appears', async () => {
    server.use(trpcMsw.documents.list.query(() => [doc('handbook.pdf', 12)]));
    await primeCache('handbook.pdf');

    server.resetHandlers(
      trpcMsw.documents.list.query(() => [
        doc('handbook.pdf', 12),
        doc('just-uploaded.pdf', 3),
      ]),
    );
    render(<DocumentsPane />, { wrapper: ScopedProviders(SCOPE) });

    expect(await screen.findByText('handbook.pdf')).toBeInTheDocument();
    expect(await screen.findByText('just-uploaded.pdf')).toBeInTheDocument();
  });
});

describe('ingest offline read — scoping and clearing', () => {
  it('never rehydrates another user’s Documents (scopeKey buster)', async () => {
    server.use(trpcMsw.documents.list.query(() => [doc('private.pdf', 7)]));
    await primeCache('private.pdf', 'user-1');

    server.resetHandlers(trpcMsw.documents.list.query(neverResolves));
    render(<DocumentsPane />, { wrapper: ScopedProviders('user-2') });

    expect(await screen.findByText('Loading documents…')).toBeInTheDocument();
    expect(screen.queryByText('private.pdf')).not.toBeInTheDocument();
  });

  it('empties the rq-ingest store on the logout path', async () => {
    server.use(trpcMsw.documents.list.query(() => [doc('handbook.pdf', 12)]));
    await primeCache('handbook.pdf');

    await clearIngestPersistedCache();
    expect(await persisted()).toHaveLength(0);

    server.resetHandlers(trpcMsw.documents.list.query(neverResolves));
    render(<DocumentsPane />, { wrapper: ScopedProviders(SCOPE) });

    expect(await screen.findByText('Loading documents…')).toBeInTheDocument();
    expect(screen.queryByText('handbook.pdf')).not.toBeInTheDocument();
  });
});
