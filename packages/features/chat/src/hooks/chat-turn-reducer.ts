import type { Message } from '../api/schemas/message-schema';

export const ERROR_TEXT = 'Sorry, there was an error processing your request.';

export type TurnPhase = 'idle' | 'sending' | 'streaming' | 'settling';

export interface TurnState {
  phase: TurnPhase;
  ownedTurnId: string | null;
  resumeConsumed: boolean;
}

export const initialTurnState: TurnState = {
  phase: 'idle',
  ownedTurnId: null,
  resumeConsumed: false,
};

export type TurnEvent =
  | { type: 'send'; text: string }
  | { type: 'sendResult'; ownedTurnId: string | null }
  | { type: 'sendFailed' }
  | { type: 'streamDelta'; chunk: string }
  | {
      type: 'streamTerminal';
      outcome: 'done' | 'cancelled' | 'error';
      messageId: string | null;
    }
  | { type: 'readerStarted'; inflightTurnId: string | null }
  | { type: 'historyPrefixLoaded'; history: Message[] | null }
  | { type: 'readerClosed' }
  | { type: 'historyReconciled'; history: Message[] | null }
  | { type: 'stopped' };

export type CacheIntent =
  | { kind: 'optimisticUserTurn'; text: string }
  | { kind: 'appendDelta'; chunk: string }
  | { kind: 'settleAssistant'; messageId: string | null }
  | { kind: 'errorAssistant' }
  | { kind: 'ensureLoadingAssistant' }
  | { kind: 'spliceHistoryPrefix'; history: Message[] }
  | { kind: 'adoptHistory'; history: Message[] }
  | { kind: 'cancelHistoryFetch' }
  | { kind: 'upsertConversation' }
  | { kind: 'invalidateList' }
  | { kind: 'invalidateInflight' }
  | { kind: 'refreshCredits' }
  | { kind: 'reconcileTurn'; turnId: string }
  | { kind: 'readHistoryForPrefix' }
  | { kind: 'readHistoryForReconcile' };

const FINISH_INTENTS: CacheIntent[] = [
  { kind: 'refreshCredits' },
  { kind: 'invalidateList' },
  { kind: 'invalidateInflight' },
];

const isAnsweredHistory = (history: Message[]) => {
  const users = history.filter((m) => m.role === 'user').length;
  const assistants = history.filter((m) => m.role === 'assistant').length;
  return users > 0 && assistants >= users;
};

export interface TurnReducerResult {
  nextState: TurnState;
  intents: CacheIntent[];
}

const result = (nextState: TurnState, intents: CacheIntent[]) => ({
  nextState,
  intents,
});

const noop = (state: TurnState) => result(state, []);

type EventOf<T extends TurnEvent['type']> = Extract<TurnEvent, { type: T }>;

const reduceSend = (state: TurnState, event: EventOf<'send'>) =>
  state.phase === 'idle'
    ? result({ ...state, phase: 'sending' }, [
        { kind: 'optimisticUserTurn', text: event.text },
        { kind: 'upsertConversation' },
      ])
    : noop(state);

const reduceSendResult = (state: TurnState, event: EventOf<'sendResult'>) =>
  state.phase === 'sending'
    ? result(
        {
          phase: 'streaming',
          ownedTurnId: event.ownedTurnId,
          resumeConsumed: true,
        },
        [],
      )
    : noop(state);

const reduceSendFailed = (state: TurnState) =>
  state.phase === 'sending'
    ? result({ ...state, phase: 'idle' }, [{ kind: 'errorAssistant' }])
    : noop(state);

const reduceStreamDelta = (state: TurnState, event: EventOf<'streamDelta'>) =>
  state.phase === 'streaming'
    ? result(state, [{ kind: 'appendDelta', chunk: event.chunk }])
    : noop(state);

const reduceStreamTerminal = (
  state: TurnState,
  event: EventOf<'streamTerminal'>,
) =>
  state.phase === 'streaming'
    ? result({ ...state, phase: 'idle', ownedTurnId: null }, [
        event.outcome === 'error'
          ? { kind: 'errorAssistant' }
          : { kind: 'settleAssistant', messageId: event.messageId },
        ...FINISH_INTENTS,
      ])
    : noop(state);

const reduceReaderStarted = (
  state: TurnState,
  event: EventOf<'readerStarted'>,
) =>
  state.phase === 'streaming'
    ? noop(state)
    : result(
        {
          phase: 'streaming',
          ownedTurnId: event.inflightTurnId,
          resumeConsumed: true,
        },
        [
          { kind: 'cancelHistoryFetch' },
          { kind: 'ensureLoadingAssistant' },
          { kind: 'readHistoryForPrefix' },
        ],
      );

const reduceHistoryPrefixLoaded = (
  state: TurnState,
  event: EventOf<'historyPrefixLoaded'>,
) =>
  state.phase === 'streaming' && event.history !== null
    ? result(state, [{ kind: 'spliceHistoryPrefix', history: event.history }])
    : noop(state);

const reduceReaderClosed = (state: TurnState) =>
  state.phase === 'streaming'
    ? result({ ...state, phase: 'settling' }, [
        { kind: 'readHistoryForReconcile' },
      ])
    : noop(state);

const reduceHistoryReconciled = (
  state: TurnState,
  event: EventOf<'historyReconciled'>,
) => {
  if (state.phase !== 'settling') return noop(state);
  const next: TurnState = { ...state, phase: 'idle', ownedTurnId: null };
  if (event.history !== null && isAnsweredHistory(event.history)) {
    return result(next, [
      { kind: 'adoptHistory', history: event.history },
      ...FINISH_INTENTS,
    ]);
  }
  const reconcile: CacheIntent[] =
    state.ownedTurnId === null
      ? []
      : [{ kind: 'reconcileTurn', turnId: state.ownedTurnId }];
  return result(next, [
    { kind: 'errorAssistant' },
    ...reconcile,
    ...FINISH_INTENTS,
  ]);
};

const reduceStopped = (state: TurnState) =>
  state.phase === 'streaming'
    ? result({ ...state, phase: 'idle', ownedTurnId: null }, [
        { kind: 'settleAssistant', messageId: null },
        ...FINISH_INTENTS,
      ])
    : noop(state);

export function turnReducer(
  state: TurnState,
  event: TurnEvent,
): TurnReducerResult {
  switch (event.type) {
    case 'send': {
      return reduceSend(state, event);
    }
    case 'sendResult': {
      return reduceSendResult(state, event);
    }
    case 'sendFailed': {
      return reduceSendFailed(state);
    }
    case 'streamDelta': {
      return reduceStreamDelta(state, event);
    }
    case 'streamTerminal': {
      return reduceStreamTerminal(state, event);
    }
    case 'readerStarted': {
      return reduceReaderStarted(state, event);
    }
    case 'historyPrefixLoaded': {
      return reduceHistoryPrefixLoaded(state, event);
    }
    case 'readerClosed': {
      return reduceReaderClosed(state);
    }
    case 'historyReconciled': {
      return reduceHistoryReconciled(state, event);
    }
    case 'stopped': {
      return reduceStopped(state);
    }
  }
}

export interface DeriveMessagesInput {
  phase: TurnPhase;
  base: Message[];
  resumedTurnId: string | null;
  inflightSuccess: boolean;
  historyFetching: boolean;
}

export function isWedgedTurn({
  phase,
  base,
  resumedTurnId,
  inflightSuccess,
  historyFetching,
}: DeriveMessagesInput) {
  return (
    phase === 'idle' &&
    resumedTurnId === null &&
    inflightSuccess &&
    !historyFetching &&
    base.length > 0 &&
    base.at(-1)?.role === 'user'
  );
}

const WEDGED_ERROR_BUBBLE: Message = {
  text: ERROR_TEXT,
  role: 'assistant',
  loading: false,
  error: true,
};

export function deriveMessages(input: DeriveMessagesInput) {
  if (!isWedgedTurn(input)) return input.base;
  return [...input.base, WEDGED_ERROR_BUBBLE];
}
