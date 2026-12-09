import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http } from 'msw';
import { setupServer } from 'msw/node';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import '@testing-library/jest-dom';

import type { SelectDataSource } from '@acme/rag/schema';

import type { Message } from '../../../../api/schemas/message-schema';
import type { MessageSources } from '../../../../api/schemas/message-source-schema';
import { ChatAssistant } from '../../../../components/chat-assistant';
import { renderWithProviders, trpcMsw } from '../../setup';

// scrollIntoView / scrollTo are not implemented in jsdom.
Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
  value: vi.fn(),
  writable: true,
});
Object.defineProperty(globalThis, 'scrollTo', {
  value: vi.fn(),
  writable: true,
});

const SESSION_ID = '00000000-0000-4000-8000-000000000000';
const WORK = '11111111-1111-4111-8111-111111111111';
const TAX = '22222222-2222-4222-8222-222222222222';
const ASSISTANT_MESSAGE = 'assistant-message-1';

const source = (id: string, name: string): SelectDataSource => ({
  id,
  ownerId: 'user_test',
  name,
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

const WORK_SOURCE = source(WORK, 'Work notes');
const TAX_SOURCE = source(TAX, 'Tax');
const WORK_PICK = { id: WORK, name: 'Work notes' };
const TAX_PICK = { id: TAX, name: 'Tax' };

const receipt = (
  messageId: string,
  sources: { id: string; name: string }[],
): MessageSources => ({ messageId, sources });

const transcript = (): Message[] => [
  {
    id: 'user-message-1',
    sessionId: SESSION_ID,
    role: 'user',
    text: 'What did I write about invoices?',
    timestamp: new Date(0),
  },
  {
    id: ASSISTANT_MESSAGE,
    sessionId: SESSION_ID,
    role: 'assistant',
    text: 'Here is what your notes say.',
    timestamp: new Date(0),
  },
];

const baseHandlers = () => [
  trpcMsw.chat.get.query(() => transcript()),
  trpcMsw.chat.inflightTurn.query(() => ({ turnId: null })),
  trpcMsw.chat.list.query(() => []),
  trpcMsw.chat.folders.list.query(() => []),
];

const sourceHandlers = ({
  list = [WORK_SOURCE, TAX_SOURCE],
  counts = [{ dataSourceId: WORK, documentCount: 4 }],
  records = [receipt(ASSISTANT_MESSAGE, [WORK_PICK, TAX_PICK])],
}: {
  list?: SelectDataSource[];
  counts?: { dataSourceId: string; documentCount: number }[];
  records?: MessageSources[];
} = {}) => [
  trpcMsw.chat.dataSources.list.query(() => list),
  trpcMsw.chat.dataSources.documentCounts.query(() => counts),
  trpcMsw.chat.dataSources.records.query(() => records),
];

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const mount = () =>
  renderWithProviders(<ChatAssistant sessionId={SESSION_ID} />);

describe('"Sources included" reads the per-Message receipt', () => {
  it('renders the receipt’s names, not the ones the Source list offers', async () => {
    server.use(
      ...baseHandlers(),
      ...sourceHandlers({
        list: [source(WORK, 'Renamed since'), source(TAX, 'Also renamed')],
        records: [receipt(ASSISTANT_MESSAGE, [WORK_PICK, TAX_PICK])],
      }),
    );
    const user = userEvent.setup();

    mount();

    const trigger = await screen.findByTestId('message-sources-trigger');
    expect(trigger).toHaveTextContent('2 sources included');

    await user.click(trigger);

    const list = screen.getByTestId('message-sources-list');
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Work notes', 'Tax']);

    expect(within(list).queryByText('Renamed since')).toBeNull();
  });

  it('renders on a cold open with the Source list never resolving', async () => {
    server.use(
      ...baseHandlers(),
      trpcMsw.chat.dataSources.records.query(() => [
        receipt(ASSISTANT_MESSAGE, [WORK_PICK]),
      ]),
      http.get(/chat\.dataSources\.list/, () => delay('infinite')),
      http.get(/chat\.dataSources\.documentCounts/, () => delay('infinite')),
    );
    const user = userEvent.setup();

    mount();

    const trigger = await screen.findByTestId('message-sources-trigger');
    await user.click(trigger);

    expect(
      within(screen.getByTestId('message-sources-list')).getByText(
        'Work notes',
      ),
    ).toBeInTheDocument();
  });

  it('discloses nothing for a Turn that recorded no Sources', async () => {
    server.use(
      ...baseHandlers(),
      ...sourceHandlers({ records: [receipt(ASSISTANT_MESSAGE, [])] }),
    );

    mount();

    await waitFor(() =>
      expect(screen.getByTestId('bot-message')).toBeInTheDocument(),
    );
    expect(screen.queryByTestId('message-sources-trigger')).toBeNull();
  });

  it('keeps the list open once expanded, and leaves the row top-aligned', async () => {
    server.use(...baseHandlers(), ...sourceHandlers());
    const user = userEvent.setup();

    mount();

    const trigger = await screen.findByTestId('message-sources-trigger');

    await user.hover(trigger);
    expect(screen.queryByTestId('message-sources-list')).toBeNull();

    await user.click(trigger);
    expect(screen.getByTestId('message-sources-list')).toBeInTheDocument();

    await user.unhover(trigger);
    expect(screen.getByTestId('message-sources-list')).toBeInTheDocument();

    const column = screen
      .getByTestId(`message-${ASSISTANT_MESSAGE}`)
      .querySelector(String.raw`.max-w-\[80\%\]`);
    expect(column?.className).toContain('items-start');
    expect(column?.className).not.toContain('items-center');
  });

  it('reveals the sources trigger on hover while the app’s actions stay put', async () => {
    server.use(...baseHandlers(), ...sourceHandlers());

    renderWithProviders(
      <ChatAssistant
        sessionId={SESSION_ID}
        // See ../../../../../docs/adr/0007-message-actions-render-slot.md
        renderMessageActions={() => (
          <button type="button" data-testid="stub-action">
            Helpful
          </button>
        )}
      />,
    );

    const trigger = await screen.findByTestId('message-sources-trigger');
    const action = screen.getByTestId('stub-action');

    expect(action.parentElement).toBe(trigger.parentElement?.parentElement);
    expect(action.className).not.toContain('opacity-0');
    expect(trigger.className).toContain('opacity-0');
    expect(trigger.className).toContain('group-hover:opacity-100');
  });
});

describe('the composer Source button', () => {
  it('lists the selected names in a tooltip without opening the panel', async () => {
    server.use(...baseHandlers(), ...sourceHandlers());
    const user = userEvent.setup();

    mount();

    const button = await screen.findByTestId('source-picker-button');
    await user.hover(button);

    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip).toHaveTextContent('Data sources');
    expect(tooltip).toHaveTextContent('Work notes');
    expect(tooltip).toHaveTextContent('Tax');
    expect(tooltip).toHaveTextContent('Click to edit');

    expect(screen.queryByTestId('source-panel')).toBeNull();
  });

  it('carries no decoration when a scope is selected', async () => {
    server.use(...baseHandlers(), ...sourceHandlers());

    mount();

    const button = await screen.findByTestId('source-picker-button');
    await waitFor(() =>
      expect(screen.queryByTestId('source-empty-pip')).toBeNull(),
    );

    expect(button).not.toHaveTextContent(/\d/);
  });

  it('marks an empty scope in amber, in the tooltip and the panel header', async () => {
    server.use(
      ...baseHandlers(),
      ...sourceHandlers({ records: [receipt(ASSISTANT_MESSAGE, [])] }),
    );
    const user = userEvent.setup();

    mount();

    const button = await screen.findByTestId('source-picker-button');
    expect(await screen.findByTestId('source-empty-pip')).toBeInTheDocument();

    await user.hover(button);
    const tooltip = await screen.findByRole('tooltip');
    const tooltipCopy = within(tooltip).getByText('No sources selected');
    expect(tooltipCopy.className).toContain('amber');

    await user.click(button);
    const scope = within(screen.getByTestId('source-panel')).getByTestId(
      'source-panel-scope',
    );
    expect(scope).toHaveTextContent('No sources selected');
    expect(scope.className).toContain('amber');
  });
});

describe('the Source panel', () => {
  it('opens on click with a row and count per Source, and the header count', async () => {
    server.use(
      ...baseHandlers(),
      ...sourceHandlers({
        counts: [
          { dataSourceId: WORK, documentCount: 4 },
          { dataSourceId: TAX, documentCount: 1 },
        ],
        records: [receipt(ASSISTANT_MESSAGE, [WORK_PICK])],
      }),
    );
    const user = userEvent.setup();

    mount();

    await user.click(await screen.findByTestId('source-picker-button'));
    const panel = screen.getByTestId('source-panel');

    await waitFor(() =>
      expect(within(panel).getByText('Work notes')).toBeInTheDocument(),
    );
    expect(within(panel).getByTestId('source-panel-scope')).toHaveTextContent(
      '1 of 2 selected',
    );

    const checkboxes = within(panel).getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(2);
    expect(checkboxes[0]).toBeChecked();
    expect(checkboxes[1]).not.toBeChecked();
    expect(within(panel).getByText('4')).toBeInTheDocument();
  });

  it('ticks and unticks a Source, and clears the whole selection', async () => {
    server.use(
      ...baseHandlers(),
      ...sourceHandlers({ records: [receipt(ASSISTANT_MESSAGE, [WORK_PICK])] }),
    );
    const user = userEvent.setup();

    mount();

    await user.click(await screen.findByTestId('source-picker-button'));
    const panel = screen.getByTestId('source-panel');
    await waitFor(() =>
      expect(within(panel).getAllByRole('checkbox')).toHaveLength(2),
    );

    await user.click(within(panel).getByRole('checkbox', { name: /Tax/ }));
    expect(within(panel).getByTestId('source-panel-scope')).toHaveTextContent(
      '2 of 2 selected',
    );

    await user.click(within(panel).getByRole('button', { name: 'Clear' }));

    expect(within(panel).getByTestId('source-panel-scope')).toHaveTextContent(
      'No sources selected',
    );
    expect(screen.getByTestId('source-empty-pip')).toBeInTheDocument();
  });

  it('filters rows by name without touching the selection', async () => {
    server.use(
      ...baseHandlers(),
      ...sourceHandlers({ records: [receipt(ASSISTANT_MESSAGE, [WORK_PICK])] }),
    );
    const user = userEvent.setup();

    mount();

    await user.click(await screen.findByTestId('source-picker-button'));
    const panel = screen.getByTestId('source-panel');
    await waitFor(() =>
      expect(within(panel).getAllByRole('checkbox')).toHaveLength(2),
    );

    await user.type(within(panel).getByTestId('source-filter'), 'tax');

    expect(within(panel).queryByText('Work notes')).toBeNull();
    expect(within(panel).getByText('Tax')).toBeInTheDocument();

    expect(within(panel).getByTestId('source-panel-scope')).toHaveTextContent(
      '1 of 2 selected',
    );
  });

  it('stays editable while a Turn is in flight, and says when the edit lands', async () => {
    server.use(
      ...baseHandlers(),
      ...sourceHandlers({ records: [receipt(ASSISTANT_MESSAGE, [WORK_PICK])] }),
      http.post(/chat\.send/, () => delay('infinite')),
    );
    const user = userEvent.setup();

    mount();

    await user.click(await screen.findByTestId('source-picker-button'));
    const panel = screen.getByTestId('source-panel');
    await waitFor(() =>
      expect(within(panel).getAllByRole('checkbox')).toHaveLength(2),
    );

    await user.type(screen.getByTestId('chat-input'), 'Another question');
    await user.click(screen.getByTestId('chat-send-button'));

    await waitFor(() =>
      expect(
        within(panel).getByText('applies from your next message'),
      ).toBeInTheDocument(),
    );

    const tax = within(panel).getByRole('checkbox', { name: /Tax/ });
    expect(tax).toBeEnabled();
    await user.click(tax);
    expect(tax).toBeChecked();
  });

  it('offers the documents page when the user owns no Sources at all', async () => {
    server.use(
      ...baseHandlers(),
      ...sourceHandlers({ list: [], counts: [], records: [] }),
    );
    const user = userEvent.setup();

    mount();

    await user.click(await screen.findByTestId('source-picker-button'));
    const panel = screen.getByTestId('source-panel');

    await waitFor(() =>
      expect(
        within(panel).getByText(
          'You have no data sources yet. Answers will not use your documents.',
        ),
      ).toBeInTheDocument(),
    );

    expect(
      within(panel).getByRole('link', { name: 'Upload documents' }),
    ).toHaveAttribute('href', '/documents');

    expect(within(panel).queryByTestId('source-filter')).toBeNull();
  });

  it('ticks a Source created inline from the panel', async () => {
    const stored = [WORK_SOURCE];
    server.use(
      ...baseHandlers(),
      trpcMsw.chat.dataSources.list.query(() => stored),
      trpcMsw.chat.dataSources.documentCounts.query(() => []),
      trpcMsw.chat.dataSources.records.query(() => []),
      trpcMsw.chat.dataSources.create.mutation(({ input }) => {
        const row = source(input.id, input.name);
        stored.push(row);
        return row;
      }),
    );
    const user = userEvent.setup();

    mount();

    await user.click(await screen.findByTestId('source-picker-button'));
    const panel = screen.getByTestId('source-panel');
    await waitFor(() =>
      expect(within(panel).getAllByRole('checkbox')).toHaveLength(1),
    );

    await user.click(within(panel).getByTestId('source-create-open'));
    await user.type(within(panel).getByTestId('source-create-input'), 'Tax');
    await user.keyboard('{Enter}');

    await waitFor(() =>
      expect(within(panel).getByTestId('source-panel-scope')).toHaveTextContent(
        '1 of 2 selected',
      ),
    );
    expect(within(panel).getByText('Tax')).toBeInTheDocument();
  });
});
