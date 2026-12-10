import { useQueryClient } from '@tanstack/react-query';
import { act, renderHook, screen, waitFor } from '@testing-library/react';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import type { SelectConversationSummary } from '../../../../api/schemas/chat-schema';
import type { SelectMessageSchema } from '../../../../api/schemas/message-schema';
import { MAX_MESSAGE_LENGTH } from '../../../../api/schemas/chat-schema';
import { useChat } from '../../../../hooks/use-chat';
import { useTRPC } from '../../../../trpc/react';
import { Providers, trpcMsw } from '../../setup';

const SESSION_ID = '00000000-0000-4000-8000-000000000001';
const TURN_ID = '00000000-0000-4000-8000-0000000000a1';

const historyMsg = (text: string): SelectMessageSchema => ({
  id: crypto.randomUUID(),
  sessionId: SESSION_ID,
  role: 'user',
  text,
  timestamp: new Date(),
});

const renderUseChat = (sessionId = SESSION_ID) =>
  renderHook(() => useChat(sessionId), { wrapper: Providers });

describe('useChat – history loading', () => {
  const server = setupServer(
    trpcMsw.chat.inflightTurn.query(() => ({ turnId: null })),
  );
  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
  afterEach(() => server.resetHandlers());
  afterAll(() => server.close());

  it('shows empty pane when chat.get returns empty (new session)', async () => {
    server.use(trpcMsw.chat.get.query(() => []));

    const { result } = renderUseChat();

    await waitFor(() => expect(result.current.isHistoryLoading).toBe(false));
    expect(result.current.messages).toEqual([]);
  });

  it('shows persisted history when chat.get returns messages', async () => {
    const msg = historyMsg('Prior user message');
    server.use(trpcMsw.chat.get.query(() => [msg]));

    const { result } = renderUseChat();

    await waitFor(() =>
      expect(result.current.messages).toContainEqual(
        expect.objectContaining({ text: 'Prior user message' }),
      ),
    );
    expect(result.current.isHistoryLoading).toBe(false);
  });

  it('falls back to empty pane when chat.get errors', async () => {
    server.use(
      trpcMsw.chat.get.query(() => {
        throw new Error('NOT_FOUND');
      }),
    );

    const { result } = renderUseChat();

    await waitFor(() => expect(result.current.isHistoryLoading).toBe(false));
    expect(result.current.messages).toEqual([]);
  });

  it('isHistoryLoading is false after query settles', async () => {
    server.use(trpcMsw.chat.get.query(() => []));

    const { result } = renderUseChat();

    await waitFor(() => expect(result.current.isHistoryLoading).toBe(false));
  });
});

describe('useChat – optimistic send', () => {
  const server = setupServer(
    trpcMsw.chat.inflightTurn.query(() => ({ turnId: null })),
  );
  beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
  afterEach(() => server.resetHandlers());
  afterAll(() => server.close());

  it('appends user message and loading assistant placeholder synchronously', async () => {
    server.use(trpcMsw.chat.get.query(() => []));

    const { result } = renderUseChat();
    await waitFor(() => expect(result.current.isHistoryLoading).toBe(false));

    act(() => result.current.send('Hello'));

    const msgs = result.current.messages;
    expect(
      msgs.find((m) => m.role === 'user' && m.text === 'Hello'),
    ).toBeDefined();
    expect(msgs.find((m) => m.role === 'assistant' && m.loading)).toBeDefined();
  });

  it('seeds localMessages from history on first send', async () => {
    const prior = historyMsg('Old message');
    server.use(trpcMsw.chat.get.query(() => [prior]));

    const { result } = renderUseChat();
    await waitFor(() =>
      expect(result.current.messages).toContainEqual(
        expect.objectContaining({ text: 'Old message' }),
      ),
    );

    act(() => result.current.send('New message'));

    const msgs = result.current.messages;
    expect(msgs[0]).toEqual(expect.objectContaining({ text: 'Old message' }));
    expect(msgs.find((m) => m.text === 'New message')).toBeDefined();
  });

  it('ignores second send while subscription is connecting', async () => {
    server.use(trpcMsw.chat.get.query(() => []));

    const { result } = renderUseChat();
    await waitFor(() => expect(result.current.isHistoryLoading).toBe(false));

    act(() => result.current.send('First'));
    const countAfterFirst = result.current.messages.length;

    act(() => result.current.send('Second'));
    expect(result.current.messages.length).toBe(countAfterFirst);
  });
});

describe('useChat – message length validation', () => {
  const server = setupServer(
    trpcMsw.chat.inflightTurn.query(() => ({ turnId: null })),
  );
  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
  afterEach(() => server.resetHandlers());
  afterAll(() => server.close());

  it('shows error message when text exceeds MAX_MESSAGE_LENGTH', async () => {
    server.use(trpcMsw.chat.get.query(() => []));

    const { result } = renderUseChat();
    await waitFor(() => expect(result.current.isHistoryLoading).toBe(false));

    const longText = 'a'.repeat(MAX_MESSAGE_LENGTH + 1);
    act(() => result.current.send(longText));

    await waitFor(() => {
      const errorMsg = result.current.messages.find(
        (m) => m.error && m.role === 'assistant',
      );
      expect(errorMsg).toBeDefined();
      expect(errorMsg?.text).toContain(`${longText.length} characters`);
    });
  });

  it('still shows the user message alongside the error', async () => {
    server.use(trpcMsw.chat.get.query(() => []));

    const { result } = renderUseChat();
    await waitFor(() => expect(result.current.isHistoryLoading).toBe(false));

    const longText = 'x'.repeat(MAX_MESSAGE_LENGTH + 1);
    act(() => result.current.send(longText));

    await waitFor(() =>
      expect(
        result.current.messages.find(
          (m) => m.role === 'user' && m.text === longText,
        ),
      ).toBeDefined(),
    );
  });

  it('does not set isLoading for a too-long message', async () => {
    server.use(trpcMsw.chat.get.query(() => []));

    const { result } = renderUseChat();
    await waitFor(() => expect(result.current.isHistoryLoading).toBe(false));

    act(() => result.current.send('b'.repeat(MAX_MESSAGE_LENGTH + 1)));

    expect(result.current.isLoading).toBe(false);
  });
});

const sendAccepted = () =>
  trpcMsw.chat.send.mutation(() => ({
    status: 'accepted' as const,
    turnId: TURN_ID,
  }));
const sendAlreadyInflight = () =>
  trpcMsw.chat.send.mutation(() => ({ status: 'alreadyInflight' as const }));

const renderChat = () =>
  renderHook(
    () => {
      const trpc = useTRPC();
      const queryClient = useQueryClient();
      const chat = useChat(SESSION_ID);
      return { chat, listKey: trpc.chat.list.queryKey(), queryClient };
    },
    { wrapper: Providers },
  );

describe('useChat – control plane', () => {
  const server = setupServer(
    trpcMsw.chat.inflightTurn.query(() => ({ turnId: null })),
  );
  beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
  afterEach(() => server.resetHandlers());
  afterAll(() => server.close());

  it('marks a Turn in-flight and prepends a "New chat" on accepted', async () => {
    server.use(
      trpcMsw.chat.get.query(() => []),
      sendAccepted(),
      trpcMsw.chat.reconcileTurn.mutation(() => ({ refunded: true })),
    );

    const { result } = renderChat();
    await waitFor(() =>
      expect(result.current.chat.isHistoryLoading).toBe(false),
    );

    act(() => result.current.chat.send('Hello'));

    expect(result.current.chat.isSending).toBe(true);

    const list = result.current.queryClient.getQueryData<
      SelectConversationSummary[]
    >(result.current.listKey);
    expect(list?.[0]).toEqual(
      expect.objectContaining({ sessionId: SESSION_ID, title: 'New chat' }),
    );
  });

  it('attaches without re-sending when a Turn is already in-flight', async () => {
    server.use(
      trpcMsw.chat.get.query(() => []),
      sendAlreadyInflight(),
    );

    const { result } = renderChat();
    await waitFor(() =>
      expect(result.current.chat.isHistoryLoading).toBe(false),
    );

    act(() => result.current.chat.send('Hello'));

    expect(result.current.chat.isSending).toBe(true);
    expect(
      result.current.chat.messages.filter(
        (m) => m.role === 'user' && m.text === 'Hello',
      ),
    ).toHaveLength(1);

    await waitFor(() => expect(result.current.chat.isSending).toBe(false));
    expect(screen.queryByText(/credits have been refunded/i)).toBeNull();
  });

  it('settles when stop() is called mid-Turn', async () => {
    server.use(
      trpcMsw.chat.get.query(() => []),
      sendAccepted(),
      trpcMsw.chat.stop.mutation(() => ({
        status: 'stopped' as const,
        turnId: TURN_ID,
      })),
    );

    const { result } = renderChat();
    await waitFor(() =>
      expect(result.current.chat.isHistoryLoading).toBe(false),
    );

    act(() => result.current.chat.send('Hello'));
    expect(result.current.chat.isSending).toBe(true);

    act(() => result.current.chat.stop());

    await waitFor(() => expect(result.current.chat.isSending).toBe(false));
  });

  it('reconciles an orphaned stream and toasts the refund', async () => {
    server.use(
      trpcMsw.chat.get.query(() => []),
      sendAccepted(),
      trpcMsw.chat.reconcileTurn.mutation(() => ({ refunded: true })),
    );

    const { result } = renderChat();
    await waitFor(() =>
      expect(result.current.chat.isHistoryLoading).toBe(false),
    );

    act(() => result.current.chat.send('Hello'));

    expect(
      await screen.findByText(
        /credits have been refunded/i,
        {},
        { timeout: 4000 },
      ),
    ).toBeInTheDocument();
  });
});
