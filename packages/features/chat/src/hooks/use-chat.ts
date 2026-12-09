import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { toast } from 'react-toastify';

import { useGenericErrorHandler } from '@acme/hooks';

import type { SelectConversationSummary } from '../api/schemas/chat-schema';
import type { Message } from '../api/schemas/message-schema';
import type { CacheIntent, TurnEvent } from './chat-turn-reducer';
import { MAX_MESSAGE_LENGTH } from '../api/schemas/chat-schema';
import {
  usePersistedQueryOptions,
  useTRPC,
  useTRPCClient,
} from '../trpc/react';
import {
  deriveMessages,
  ERROR_TEXT,
  initialTurnState,
  turnReducer,
} from './chat-turn-reducer';

const loadingAssistant = () =>
  ({
    text: '',
    role: 'assistant',
    loading: true,
    error: false,
  }) satisfies Message;

export function useChat(
  sessionId: string,
  onTokensConsumed?: () => void,
  onSend?: () => void,
) {
  const genericErrorHandle = useGenericErrorHandler();
  const trpc = useTRPC();
  const trpcClient = useTRPCClient();
  const queryClient = useQueryClient();
  const persisted = usePersistedQueryOptions();
  const scrollToBottomRef = useRef<(() => void) | null>(null);

  const [turnState, setTurnState] = useState(initialTurnState);
  const stateRef = useRef(turnState);

  const getKey = trpc.chat.get.queryKey({ sessionId });

  const historyQuery = useQuery(
    trpc.chat.get.queryOptions({ sessionId }, { retry: false, ...persisted }),
  );

  const inflightQuery = useQuery(
    trpc.chat.inflightTurn.queryOptions({ conversationId: sessionId }),
  );
  const resumedTurnId = inflightQuery.data?.turnId ?? null;

  const base = historyQuery.data ?? [];

  const messages = deriveMessages({
    phase: turnState.phase,
    base,
    resumedTurnId,
    inflightSuccess: inflightQuery.isSuccess,
    historyFetching: historyQuery.isFetching,
  });

  const isHistoryLoading =
    turnState.phase === 'idle' && base.length === 0 && historyQuery.isFetching;

  const setMessages = (updater: (prev: Message[]) => Message[]) => {
    queryClient.setQueryData(getKey, (prev) => updater(prev ?? []));
  };

  const appendToLastAssistant = (chunk: string) => {
    setMessages((prev) =>
      prev.map((m, i) =>
        i === prev.length - 1
          ? { ...m, text: m.text + chunk, loading: false }
          : m,
      ),
    );
  };

  const settleLastAssistant = (messageId: string | null) => {
    setMessages((prev) =>
      prev.map((m, i) =>
        i === prev.length - 1
          ? { ...m, id: messageId ?? m.id, sessionId, loading: false }
          : m,
      ),
    );
  };

  const markLastAssistantError = () => {
    setMessages((prev) =>
      prev.map((m, i) =>
        i === prev.length - 1
          ? { ...m, error: true, loading: false, text: ERROR_TEXT }
          : m,
      ),
    );
  };

  const listKey = trpc.chat.list.queryKey();
  const upsertConversationInList = () => {
    queryClient.setQueryData<SelectConversationSummary[]>(listKey, (old) => {
      const now = new Date();
      const existing = old ?? [];
      const current = existing.find((c) => c.sessionId === sessionId);
      const rest = existing.filter((c) => c.sessionId !== sessionId);
      const next: SelectConversationSummary = current
        ? { ...current, updatedAt: now }
        : { sessionId, title: 'New chat', updatedAt: now, folderId: null };
      return [next, ...rest];
    });
  };

  const reconcileMutation = useMutation(
    trpc.chat.reconcileTurn.mutationOptions({
      onSuccess: () => {
        toast.error('Generation failed — your credits have been refunded.', {
          autoClose: 6000,
          closeButton: true,
        });
      },
      onError: (error) => genericErrorHandle(error),
    }),
  );

  function dispatch(event: TurnEvent) {
    const { nextState, intents } = turnReducer(stateRef.current, event);
    stateRef.current = nextState;
    setTurnState(nextState);
    for (const intent of intents) applyIntent(intent);
  }

  function readHistory(toEvent: (history: Message[] | null) => TurnEvent) {
    void (async () => {
      let history: Message[] | null = null;
      try {
        history = await trpcClient.chat.get.query({ sessionId });
      } catch {
        history = null;
      }
      dispatch(toEvent(history));
    })();
  }

  function applyIntent(intent: CacheIntent) {
    switch (intent.kind) {
      case 'optimisticUserTurn': {
        void queryClient.cancelQueries(
          trpc.chat.get.queryFilter({ sessionId }),
        );
        setMessages((prev) => [
          ...prev,
          { text: intent.text, role: 'user', loading: false, error: false },
          loadingAssistant(),
        ]);
        return;
      }
      case 'appendDelta': {
        appendToLastAssistant(intent.chunk);
        return;
      }
      case 'settleAssistant': {
        settleLastAssistant(intent.messageId);
        return;
      }
      case 'errorAssistant': {
        markLastAssistantError();
        return;
      }
      case 'ensureLoadingAssistant': {
        setMessages((prev) => {
          const tail = prev.at(-1);
          if (tail?.role === 'assistant' && tail.loading) return prev;
          return [...prev, loadingAssistant()];
        });
        return;
      }
      case 'spliceHistoryPrefix': {
        setMessages((prev) => {
          const tail = prev.at(-1);
          if (tail?.role !== 'assistant') return prev;
          return [...intent.history, tail];
        });
        return;
      }
      case 'adoptHistory': {
        queryClient.setQueryData(getKey, intent.history);
        return;
      }
      case 'cancelHistoryFetch': {
        void queryClient.cancelQueries(
          trpc.chat.get.queryFilter({ sessionId }),
        );
        return;
      }
      case 'upsertConversation': {
        upsertConversationInList();
        return;
      }
      case 'invalidateList': {
        void queryClient.invalidateQueries(trpc.chat.list.queryFilter());
        return;
      }
      case 'invalidateInflight': {
        void queryClient.invalidateQueries(
          trpc.chat.inflightTurn.queryFilter(),
        );
        return;
      }
      case 'refreshCredits': {
        onTokensConsumed?.();
        return;
      }
      case 'reconcileTurn': {
        reconcileMutation.mutate({
          conversationId: sessionId,
          turnId: intent.turnId,
        });
        return;
      }
      case 'readHistoryForPrefix': {
        readHistory((history) => ({ type: 'historyPrefixLoaded', history }));
        return;
      }
      case 'readHistoryForReconcile': {
        readHistory((history) => ({ type: 'historyReconciled', history }));
        return;
      }
    }
  }

  const shouldResume =
    resumedTurnId !== null &&
    !turnState.resumeConsumed &&
    turnState.phase === 'idle';

  useSubscription({
    ...trpc.chat.stream.subscriptionOptions({ conversationId: sessionId }),
    enabled: turnState.phase === 'streaming' || shouldResume,
    onData: ({ data: event }) => {
      if (event.type === 'delta') {
        dispatch({ type: 'streamDelta', chunk: event.chunk });
        return;
      }
      dispatch({
        type: 'streamTerminal',
        outcome: event.type,
        messageId: event.type === 'error' ? null : event.messageId,
      });
    },
    onStarted: () => {
      dispatch({
        type: 'readerStarted',
        inflightTurnId:
          queryClient.getQueryData<{ turnId: string | null }>(
            trpc.chat.inflightTurn.queryKey({ conversationId: sessionId }),
          )?.turnId ?? null,
      });
      setTimeout(() => scrollToBottomRef.current?.(), 0);
    },
    onError: () => dispatch({ type: 'readerClosed' }),
    onConnectionStateChange: (data) => {
      if (data.state === 'idle') dispatch({ type: 'readerClosed' });
    },
  });

  const sendMutation = useMutation({
    ...trpc.chat.send.mutationOptions(),
    onSuccess: (result, variables) => {
      dispatch({
        type: 'sendResult',
        ownedTurnId: result.status === 'accepted' ? variables.turnId : null,
      });
    },
    onError: (error) => {
      dispatch({ type: 'sendFailed' });
      genericErrorHandle(error);
    },
  });

  const isSending = turnState.phase !== 'idle';

  const send = (text: string, dataSourceIds: string[] = []) => {
    if (stateRef.current.phase !== 'idle') return;

    if (text.length > MAX_MESSAGE_LENGTH) {
      setMessages((prev) => [
        ...prev,
        { text, role: 'user', loading: false, error: false },
        {
          text: `Message is too long (${text.length} characters). Please keep messages under ${MAX_MESSAGE_LENGTH} characters.`,
          role: 'assistant',
          loading: false,
          error: true,
        },
      ]);
      return;
    }

    dispatch({ type: 'send', text });

    onSend?.();

    sendMutation.mutate({
      query: text,
      conversationId: sessionId,
      turnId: crypto.randomUUID(),
      dataSourceIds,
    });
  };

  const stopMutation = useMutation({
    ...trpc.chat.stop.mutationOptions(),
    onSuccess: () => dispatch({ type: 'stopped' }),
    onError: (error) => genericErrorHandle(error),
  });

  const stop = () => {
    if (stateRef.current.phase !== 'streaming') return;
    stopMutation.mutate({ conversationId: sessionId });
  };

  const deleteMutation = useMutation(
    trpc.chat.delete.mutationOptions({
      onError: (error) => {
        genericErrorHandle(error);
      },
    }),
  );

  const deleteChat = (sessionId: string) => {
    deleteMutation.mutate({
      sessionId,
    });
  };

  return {
    messages,
    isLoading: isSending,
    isSending,
    isHistoryLoading,
    send,
    stop,
    scrollToBottomRef,
    deleteChat,
  };
}
