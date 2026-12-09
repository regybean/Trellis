'use client';

import type React from 'react';
import { useState } from 'react';

import type { Message } from '../api/schemas/message-schema';
import { ChatAssistant } from './chat-assistant';
import { ConversationSidebar } from './conversation-sidebar';

// Reconcile the address bar to `target` via `replaceState` — not `pushState` (no
// back-stack entry / popstate to keep in sync) and never the framework router (a
// router navigation refetches and remounts the segment, tearing the live SSE
// stream and invalidating Next's App Router cache). Pass through the *existing*
// `history.state` rather than `null` so Next's patched `replaceState` keeps its
// per-entry router bookkeeping instead of corrupting the cache. Idempotent: a
// no-op when the URL already matches (deep link on mount, a resend after the id
// is already stamped).
function syncUrl(target: string) {
  if (globalThis.location.pathname !== target) {
    globalThis.history.replaceState(globalThis.history.state, '', target);
  }
}

interface ConversationViewProps {
  initialSessionId?: string;
  basePath?: string;
  onTokensConsumed?: () => void;
  renderMessageActions?: (message: Message) => React.ReactNode;
  documentsPath?: string;
}

export function ConversationView({
  initialSessionId,
  basePath = '/chat-assistant',
  onTokensConsumed,
  renderMessageActions,
  documentsPath,
}: ConversationViewProps) {
  const [sessionId, setSessionId] = useState(
    () => initialSessionId ?? crypto.randomUUID(),
  );

  const select = (id: string) => {
    setSessionId(id);
    syncUrl(`${basePath}/${id}`);
  };

  const newConversation = () => {
    setSessionId(crypto.randomUUID());
    syncUrl(basePath);
  };

  return (
    <div className="flex h-full min-h-0">
      <ConversationSidebar
        currentSessionId={sessionId}
        onSelect={select}
        onNewConversation={newConversation}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <ChatAssistant
          key={sessionId}
          sessionId={sessionId}
          onTokensConsumed={onTokensConsumed}
          onSend={() => syncUrl(`${basePath}/${sessionId}`)}
          renderMessageActions={renderMessageActions}
          documentsPath={documentsPath}
        />
      </div>
    </div>
  );
}
