import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import '@testing-library/jest-dom';

import { DocumentsPage } from '../../../../components/documents-page';
import { renderWithProviders, trpcMsw } from '../../setup';

const WORK = '11111111-1111-4111-8111-111111111111';
const TAX = '22222222-2222-4222-8222-222222222222';
const EMPTY = '33333333-3333-4333-8333-333333333333';

const source = (id: string, name: string) => ({
  id,
  ownerId: 'user-1',
  name,
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

const doc = (
  dataSourceId: string,
  dataSourceName: string,
  filename: string,
) => ({
  dataSourceId,
  dataSourceName,
  filename,
  count: 3,
  uploadTimestamp: 1,
});

const THREE_SOURCES = [
  source(WORK, 'Work notes'),
  source(TAX, 'Tax'),
  source(EMPTY, 'Recipes'),
];

const TWO_DOCS = [
  doc(WORK, 'Work notes', 'a.pdf'),
  doc(TAX, 'Tax', 'return.pdf'),
];

const limitsHandler = (
  maxDataSourcesPerUser = 10,
  maxDocumentsPerDataSource = 50,
) =>
  trpcMsw.dataSources.limits.query(() => ({
    maxDataSourcesPerUser,
    maxDocumentsPerDataSource,
  }));

const txtFile = (name: string) =>
  new File(['indexable content'], name, { type: 'text/plain' });

const server = setupServer(
  trpcMsw.documents.progressSnapshot.query(() => ({
    uploads: [],
    lastId: '0-0',
  })),
  limitsHandler(),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const renderPage = () => renderWithProviders(<DocumentsPage />);

describe('DocumentsPage', () => {
  it('lists the Sources with counts, the roll-up row and the cap', async () => {
    server.use(
      trpcMsw.dataSources.list.query(() => THREE_SOURCES),
      trpcMsw.documents.list.query(() => TWO_DOCS),
    );

    renderPage();

    expect(await screen.findByText('Work notes')).toBeInTheDocument();
    expect(screen.getByText('Tax')).toBeInTheDocument();
    expect(screen.getByText('Recipes')).toBeInTheDocument();
    expect(screen.getByText('3/10')).toBeInTheDocument();
    const rollUp = screen.getByRole('button', { name: /^All documents/ });
    expect(
      screen.getByRole('heading', { name: 'All documents' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(rollUp).toHaveTextContent('2'));
  });

  it('names each row’s Source in the roll-up and drops the name inside one', async () => {
    server.use(
      trpcMsw.dataSources.list.query(() => THREE_SOURCES),
      trpcMsw.documents.list.query(() => TWO_DOCS),
    );

    const user = userEvent.setup();
    renderPage();

    expect(
      await screen.findByText(/Work notes · 3 chunks/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Tax · 3 chunks/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Work notes/ }));

    expect(screen.getByText('a.pdf')).toBeInTheDocument();
    expect(screen.queryByText('return.pdf')).not.toBeInTheDocument();
    expect(screen.getByText('3 chunks')).toBeInTheDocument();
  });

  it('deletes a Source with no documents immediately, with no confirm', async () => {
    let listCalls = 0;
    server.use(
      trpcMsw.dataSources.list.query(() => {
        listCalls += 1;
        return listCalls === 1 ? THREE_SOURCES : THREE_SOURCES.slice(0, 2);
      }),
      trpcMsw.documents.list.query(() => TWO_DOCS),
      trpcMsw.dataSources.delete.mutation(() => ({
        id: EMPTY,
        deletedChunkCount: 0,
      })),
    );

    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole('button', {
        name: /delete data source recipes/i,
      }),
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('Data source deleted')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText('Recipes')).not.toBeInTheDocument(),
    );
  });

  it('demands the typed name to delete a Source with documents, and states the count', async () => {
    server.use(
      trpcMsw.dataSources.list.query(() => THREE_SOURCES),
      trpcMsw.documents.list.query(() => [
        ...TWO_DOCS,
        doc(WORK, 'Work notes', 'b.pdf'),
      ]),
      trpcMsw.dataSources.delete.mutation(() => ({
        id: WORK,
        deletedChunkCount: 6,
      })),
    );

    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole('button', {
        name: /delete data source work notes/i,
      }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(/Delete .Work notes.\?/),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        /This deletes 2 documents and everything indexed/,
      ),
    ).toBeInTheDocument();

    const confirm = within(dialog).getByRole('button', {
      name: /delete data source/i,
    });
    expect(confirm).toBeDisabled();

    await user.type(
      within(dialog).getByLabelText(/confirm data source name/i),
      'Work note',
    );
    expect(confirm).toBeDisabled();

    await user.type(
      within(dialog).getByLabelText(/confirm data source name/i),
      's',
    );
    expect(confirm).toBeEnabled();
  });

  it('deletes a Document from a hover trash with no confirmation', async () => {
    let listCalls = 0;
    server.use(
      trpcMsw.dataSources.list.query(() => THREE_SOURCES),
      trpcMsw.documents.list.query(() => {
        listCalls += 1;
        return listCalls === 1 ? TWO_DOCS : TWO_DOCS.slice(1);
      }),
      trpcMsw.documents.delete.mutation(() => ({
        deletedCount: 3,
        fileName: 'a.pdf',
      })),
    );

    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole('button', { name: /delete a\.pdf/i }),
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('Document deleted')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText('a.pdf')).not.toBeInTheDocument(),
    );
  });

  it('inherits the destination when standing inside a Source', async () => {
    server.use(
      trpcMsw.dataSources.list.query(() => THREE_SOURCES),
      trpcMsw.documents.list.query(() => TWO_DOCS),
    );

    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole('button', { name: /^Work notes/ }),
    );
    await user.click(screen.getByRole('button', { name: /upload documents/i }));

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText('Upload to Work notes'),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByLabelText(/^data source$/i),
    ).not.toBeInTheDocument();
    expect(within(dialog).getByText('49 slots left')).toBeInTheDocument();
  });

  it('offers the destination select in the same popup from the roll-up', async () => {
    server.use(
      trpcMsw.dataSources.list.query(() => THREE_SOURCES),
      trpcMsw.documents.list.query(() => TWO_DOCS),
    );

    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole('button', { name: /upload documents/i }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Upload documents')).toBeInTheDocument();
    const select = within(dialog).getByRole('combobox', {
      name: /data source/i,
    });

    await user.click(select);

    const options = await screen.findAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      'Work notes',
      'Tax',
      'Recipes',
      '＋ New data source…',
    ]);

    await user.click(screen.getByRole('option', { name: /new data source/i }));
    expect(
      await within(dialog).findByLabelText(/new data source name/i),
    ).toHaveValue('');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('makes a new Source the only destination when the user has none', async () => {
    server.use(
      trpcMsw.dataSources.list.query(() => []),
      trpcMsw.documents.list.query(() => []),
    );

    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('No data sources yet')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /upload documents/i }));

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).queryByRole('combobox', { name: /data source/i }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByLabelText(/new data source name/i),
    ).toBeInTheDocument();
  });

  it('rejects a colliding inline-create name without adding a row', async () => {
    server.use(
      trpcMsw.dataSources.list.query(() => THREE_SOURCES),
      trpcMsw.documents.list.query(() => TWO_DOCS),
      trpcMsw.dataSources.create.mutation(() => source(EMPTY, 'Work notes')),
    );

    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole('button', { name: /new data source/i }),
    );
    await user.type(
      screen.getByLabelText(/new data source name/i),
      'work notes{Enter}',
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You already have a data source called "Work notes".',
    );
    expect(screen.getByText('3/10')).toBeInTheDocument();
  });

  it('creates from the rail and lands the user in the new Source', async () => {
    const created = source('44444444-4444-4444-8444-444444444444', 'Receipts');
    let listCalls = 0;
    server.use(
      trpcMsw.dataSources.list.query(() => {
        listCalls += 1;
        return listCalls === 1 ? THREE_SOURCES : [...THREE_SOURCES, created];
      }),
      trpcMsw.documents.list.query(() => TWO_DOCS),
      trpcMsw.dataSources.create.mutation(() => created),
    );

    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole('button', { name: /new data source/i }),
    );
    await user.type(
      screen.getByLabelText(/new data source name/i),
      'Receipts{Enter}',
    );

    expect(
      await screen.findByRole('heading', { name: 'Receipts' }),
    ).toBeInTheDocument();
  });

  it('creates once when the in-flight create blurs the field it disabled', async () => {
    const created = source('44444444-4444-4444-8444-444444444444', 'Receipts');
    const creates: string[] = [];
    server.use(
      trpcMsw.dataSources.list.query(() => THREE_SOURCES),
      trpcMsw.documents.list.query(() => TWO_DOCS),
      trpcMsw.dataSources.create.mutation(async ({ input }) => {
        creates.push(input.name);
        await delay(80);
        return created;
      }),
    );

    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole('button', { name: /new data source/i }),
    );
    const input = screen.getByLabelText(/new data source name/i);
    await user.type(input, 'Receipts{Enter}');

    // The blur a real browser fires when `disabled={isCreating}` lands on the
    // focused field. jsdom does not implement that half of the focus fixup
    // rule, so the event is dispatched here rather than provoked — without it
    // this case passes against the bug it exists to catch.
    await waitFor(() => expect(input).toBeDisabled());
    fireEvent.blur(input, { relatedTarget: null });

    await waitFor(() =>
      expect(
        screen.queryByLabelText(/new data source name/i),
      ).not.toBeInTheDocument(),
    );
    expect(creates).toEqual(['Receipts']);
  });

  it('disables inline create once the user is at the cap', async () => {
    server.use(
      trpcMsw.dataSources.list.query(() => THREE_SOURCES),
      trpcMsw.documents.list.query(() => TWO_DOCS),
      limitsHandler(3),
    );

    renderPage();

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /new data source/i }),
      ).toBeDisabled(),
    );
    expect(screen.getByText('3/3')).toBeInTheDocument();
  });

  it('does not create a Source when a rail control takes the focus mid-name', async () => {
    server.use(
      trpcMsw.dataSources.list.query(() => THREE_SOURCES),
      trpcMsw.documents.list.query(() => TWO_DOCS),
      trpcMsw.dataSources.create.mutation(() =>
        source('44444444-4444-4444-8444-444444444444', 'Receipts'),
      ),
    );

    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole('button', { name: /new data source/i }),
    );
    await user.type(screen.getByLabelText(/new data source name/i), 'Receipts');

    await user.click(
      screen.getByRole('button', { name: /delete data source work notes/i }),
    );

    expect(await screen.findByRole('dialog')).toHaveTextContent(
      /Delete .Work notes./,
    );
    expect(screen.getByText('3/10')).toBeInTheDocument();
    expect(screen.getByLabelText(/new data source name/i)).toHaveValue(
      'Receipts',
    );
  });

  it('commits the draft when the focus leaves the rail entirely', async () => {
    const created = source('44444444-4444-4444-8444-444444444444', 'Receipts');
    let listCalls = 0;
    server.use(
      trpcMsw.dataSources.list.query(() => {
        listCalls += 1;
        return listCalls === 1 ? THREE_SOURCES : [...THREE_SOURCES, created];
      }),
      trpcMsw.documents.list.query(() => TWO_DOCS),
      trpcMsw.dataSources.create.mutation(() => created),
    );

    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole('button', { name: /new data source/i }),
    );
    await user.type(screen.getByLabelText(/new data source name/i), 'Receipts');
    await user.click(screen.getByRole('heading', { name: 'All documents' }));

    expect(
      await screen.findByRole('heading', { name: 'Receipts' }),
    ).toBeInTheDocument();
  });

  it('shows the headroom of the one Source it preselected, unprompted', async () => {
    server.use(
      trpcMsw.dataSources.list.query(() => [source(WORK, 'Work notes')]),
      trpcMsw.documents.list.query(() => [doc(WORK, 'Work notes', 'a.pdf')]),
    );

    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole('button', { name: /upload documents/i }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByText('49 slots left'),
    ).toBeInTheDocument();
  });

  it('refuses an empty batch beside the file field, never in a toast', async () => {
    server.use(
      trpcMsw.dataSources.list.query(() => THREE_SOURCES),
      trpcMsw.documents.list.query(() => TWO_DOCS),
    );

    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole('button', { name: /^Work notes/ }),
    );
    await user.click(screen.getByRole('button', { name: /upload documents/i }));

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /^Upload$/ }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Choose at least one file to upload.',
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('refuses a batch bigger than the destination headroom, inline', async () => {
    server.use(
      trpcMsw.dataSources.list.query(() => THREE_SOURCES),
      trpcMsw.documents.list.query(() => TWO_DOCS),
      limitsHandler(10, 3),
    );

    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole('button', { name: /^Work notes/ }),
    );
    await user.click(screen.getByRole('button', { name: /upload documents/i }));

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('2 slots left')).toBeInTheDocument();

    await user.upload(within(dialog).getByLabelText(/^files$/i), [
      txtFile('a.txt'),
      txtFile('b.txt'),
      txtFile('c.txt'),
    ]);
    await user.click(within(dialog).getByRole('button', { name: /^Upload$/ }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'That data source has room for 2 more documents.',
    );
  });

  it('rejects a colliding name in the upload dialog’s inline create', async () => {
    server.use(
      trpcMsw.dataSources.list.query(() => THREE_SOURCES),
      trpcMsw.documents.list.query(() => TWO_DOCS),
      trpcMsw.dataSources.create.mutation(() => source(EMPTY, 'Work notes')),
    );

    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole('button', { name: /upload documents/i }),
    );

    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('combobox', { name: /data source/i }),
    );
    await user.click(screen.getByRole('option', { name: /new data source/i }));

    await user.type(
      await within(dialog).findByLabelText(/new data source name/i),
      'work notes',
    );
    await user.upload(
      within(dialog).getByLabelText(/^files$/i),
      txtFile('a.txt'),
    );
    await user.click(within(dialog).getByRole('button', { name: /^Upload$/ }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'You already have a data source called "Work notes".',
    );
    expect(screen.getByText('3/10')).toBeInTheDocument();
  });
  it('lists the chosen files under a trigger that always reads Choose files', async () => {
    server.use(
      trpcMsw.dataSources.list.query(() => THREE_SOURCES),
      trpcMsw.documents.list.query(() => TWO_DOCS),
    );

    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole('button', { name: /^Work notes/ }),
    );
    await user.click(screen.getByRole('button', { name: /upload documents/i }));

    const dialog = await screen.findByRole('dialog');
    const trigger = within(dialog).getByText('Choose files');

    await user.upload(within(dialog).getByLabelText(/^files$/i), [
      txtFile('a.txt'),
      txtFile('b.txt'),
    ]);

    expect(await within(dialog).findByText('a.txt')).toBeInTheDocument();
    expect(within(dialog).getByText('b.txt')).toBeInTheDocument();
    expect(trigger).toHaveTextContent('Choose files');
  });

  it('appends a second pick to the batch and removes a file from it', async () => {
    server.use(
      trpcMsw.dataSources.list.query(() => THREE_SOURCES),
      trpcMsw.documents.list.query(() => TWO_DOCS),
    );

    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole('button', { name: /^Work notes/ }),
    );
    await user.click(screen.getByRole('button', { name: /upload documents/i }));

    const dialog = await screen.findByRole('dialog');
    const input = within(dialog).getByLabelText(/^files$/i);

    await user.upload(input, [txtFile('a.txt')]);
    await user.upload(input, [txtFile('b.txt')]);

    expect(await within(dialog).findByText('b.txt')).toBeInTheDocument();
    expect(within(dialog).getByText('a.txt')).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('button', { name: 'Remove a.txt' }),
    );

    expect(within(dialog).queryByText('a.txt')).not.toBeInTheDocument();
    expect(within(dialog).getByText('b.txt')).toBeInTheDocument();

    await user.upload(input, [txtFile('a.txt')]);
    expect(await within(dialog).findByText('a.txt')).toBeInTheDocument();
  });
});
