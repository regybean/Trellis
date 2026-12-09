import { useQueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { setupServer } from 'msw/node';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';

import type { SelectDataSource } from '@acme/rag/schema';

import type { MessageSources } from '../../../../api/schemas/message-source-schema';
import { useSourceSelection } from '../../../../hooks/use-source-selection';
import { Providers, trpcMsw } from '../../setup';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

beforeEach(() => {
  server.use(trpcMsw.chat.dataSources.documentCounts.query(() => []));
});

const CONVERSATION = '99999999-9999-4999-8999-999999999999';
const WORK = '11111111-1111-4111-8111-111111111111';
const TAX = '22222222-2222-4222-8222-222222222222';

const source = (id: string, name: string): SelectDataSource => ({
  id,
  ownerId: 'user_test',
  name,
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

const receipt = (
  messageId: string,
  sources: { id: string; name: string }[],
): MessageSources => ({ messageId, sources });

const WORK_SOURCE = source(WORK, 'Work notes');
const TAX_SOURCE = source(TAX, 'Tax');
const WORK_PICK = { id: WORK, name: 'Work notes' };
const TAX_PICK = { id: TAX, name: 'Tax' };

const renderSelection = () =>
  renderHook(
    () => ({
      selection: useSourceSelection(CONVERSATION),
      queryClient: useQueryClient(),
    }),
    { wrapper: Providers },
  );

describe('useSourceSelection – restore on a fresh mount', () => {
  it('ticks the Sources named by the latest record, with their names', async () => {
    server.use(
      trpcMsw.chat.dataSources.list.query(() => [WORK_SOURCE, TAX_SOURCE]),
      trpcMsw.chat.dataSources.records.query(() => [
        receipt('m1', [TAX_PICK]),
        receipt('m2', [WORK_PICK, TAX_PICK]),
      ]),
    );

    const { result } = renderSelection();

    await waitFor(() =>
      expect(result.current.selection.selected).toEqual([WORK_PICK, TAX_PICK]),
    );
    expect(result.current.selection.isEmptyScope).toBe(false);
  });

  it('ticks nothing when the latest record is the empty set', async () => {
    server.use(
      trpcMsw.chat.dataSources.list.query(() => [WORK_SOURCE, TAX_SOURCE]),
      trpcMsw.chat.dataSources.records.query(() => [
        receipt('m1', [WORK_PICK]),
        receipt('m2', []),
      ]),
    );

    const { result } = renderSelection();

    await waitFor(() =>
      expect(result.current.selection.sources).toHaveLength(2),
    );
    expect(result.current.selection.selected).toEqual([]);
    expect(result.current.selection.isEmptyScope).toBe(true);
  });

  it('ticks nothing for a Conversation with no Turn yet', async () => {
    server.use(
      trpcMsw.chat.dataSources.list.query(() => [WORK_SOURCE]),
      trpcMsw.chat.dataSources.records.query(() => []),
    );

    const { result } = renderSelection();

    await waitFor(() =>
      expect(result.current.selection.sources).toHaveLength(1),
    );
    expect(result.current.selection.selected).toEqual([]);
  });

  it('keeps a cleared selection instead of snapping back to the record', async () => {
    server.use(
      trpcMsw.chat.dataSources.list.query(() => [WORK_SOURCE]),
      trpcMsw.chat.dataSources.records.query(() => [
        receipt('m1', [WORK_PICK]),
      ]),
    );

    const { result } = renderSelection();
    await waitFor(() =>
      expect(result.current.selection.selected).toEqual([WORK_PICK]),
    );

    act(() => result.current.selection.clear());

    expect(result.current.selection.selected).toEqual([]);
    expect(result.current.selection.isEmptyScope).toBe(true);
  });
});

describe('useSourceSelection – reconciliation with the owned list', () => {
  it('unticks a Source deleted elsewhere when the list settles again', async () => {
    let listCalls = 0;
    server.use(
      trpcMsw.chat.dataSources.list.query(() => {
        listCalls += 1;
        return listCalls === 1 ? [WORK_SOURCE, TAX_SOURCE] : [TAX_SOURCE];
      }),
      trpcMsw.chat.dataSources.records.query(() => [
        receipt('m1', [WORK_PICK, TAX_PICK]),
      ]),
    );

    const { result } = renderSelection();
    await waitFor(() =>
      expect(result.current.selection.selected).toEqual([WORK_PICK, TAX_PICK]),
    );

    await act(async () => {
      await result.current.queryClient.invalidateQueries();
    });

    await waitFor(() =>
      expect(result.current.selection.selected).toEqual([TAX_PICK]),
    );
  });

  it('raises the empty-scope flag when reconciliation empties the selection', async () => {
    let listCalls = 0;
    server.use(
      trpcMsw.chat.dataSources.list.query(() => {
        listCalls += 1;
        return listCalls === 1 ? [WORK_SOURCE] : [];
      }),
      trpcMsw.chat.dataSources.records.query(() => [
        receipt('m1', [WORK_PICK]),
      ]),
    );

    const { result } = renderSelection();
    await waitFor(() =>
      expect(result.current.selection.isEmptyScope).toBe(false),
    );

    await act(async () => {
      await result.current.queryClient.invalidateQueries();
    });

    await waitFor(() =>
      expect(result.current.selection.isEmptyScope).toBe(true),
    );
    expect(result.current.selection.selected).toEqual([]);
    expect(result.current.selection.hasNoSources).toBe(true);
  });

  it('does not untick anything while the list is still in flight', async () => {
    server.use(
      trpcMsw.chat.dataSources.list.query(
        () =>
          new Promise<never>(() => {
            // never resolves — the owned list stays in flight
          }),
      ),
      trpcMsw.chat.dataSources.records.query(() => [
        receipt('m1', [WORK_PICK]),
      ]),
    );

    const { result } = renderSelection();

    await waitFor(() =>
      expect(result.current.selection.selected).toEqual([WORK_PICK]),
    );
    expect(result.current.selection.isLoadingSources).toBe(true);
  });
});
