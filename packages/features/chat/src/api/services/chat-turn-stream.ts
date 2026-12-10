import { stepCountIs } from 'ai';

import type { SourceSelection } from '@acme/rag/schema';
import { resolveRetrievalScope } from '@acme/rag/server';

import { chatAgent } from './chat-agent';

const TURN_STEP_BUDGET = 5;

export interface StreamScopedTurnOptions {
  conversationId: string;
  userId: string;
  query: string;
  dataSourceIds: SourceSelection;
}

export async function streamScopedTurn({
  conversationId,
  userId,
  query,
  dataSourceIds,
}: StreamScopedTurnOptions) {
  const { requestContext, hasSources } = await resolveRetrievalScope({
    ownerId: userId,
    dataSourceIds,
  });

  return chatAgent.stream(query, {
    // readOnly: true — Mastra recalls context but does NOT auto-persist the
    // user or assistant turn. The worker persists the assistant message
    // explicitly on terminal, so it controls the messageId and the timing.
    memory: {
      thread: conversationId,
      resource: userId,
      options: { readOnly: true },
    },
    // An empty VALIDATED scope offers the agent no retrieval tool at all, which
    // costs no query embedding, no scan and fewer prompt tokens — and the empty
    // set is both the default and sticky, so this is the common path. Mastra
    // applies `activeTools` with a null check rather than a length check, so
    // `[]` yields zero tools; it does not degrade into "all tools" the way an
    // empty filter degrades into "no filtering".
    //
    // `hasSources` comes from rag's NARROWED scope and is deliberately not
    // recomputed from `dataSourceIds` here. A Turn whose every selected Source
    // was deleted since the send has a non-empty raw array and an empty scope,
    // so a local `dataSourceIds.length > 0` would attach the tool to a Turn
    // that can retrieve nothing.
    //
    // Safe in both directions: a wrong `[]` means retrieval silently does not
    // happen (a degraded answer, fail-closed), a wrong `undefined` means a
    // round trip that retrieves nothing. Neither leaks, because the filter
    // below is built and validated unconditionally either way. This is a
    // performance branch sitting above an unbranched privacy boundary.
    activeTools: hasSources ? undefined : [],
    requestContext,
    stopWhen: stepCountIs(TURN_STEP_BUDGET),
  });
}
