'use client';

import type React from 'react';
import { useState } from 'react';

import { Button, MessageInput } from '@acme/ui';

import type { Message } from '../api/schemas/message-schema';
import { getAppInfo } from '../data/app-info';
import { env } from '../env';
import { useChat } from '../hooks/use-chat';
import { useSourceSelection } from '../hooks/use-source-selection';
import { EmptyState } from './empty-state';
import MessageList, { MessageListSkeleton } from './message-list';
import { SourcePanel } from './source-panel';
import { SourcePickerButton } from './source-picker-button';

const DISCLAIMER =
  'Disclaimer: The information is for general purposes only and should not be considered professional advice. Use at your own risk. Responses may be stored for improvement purposes.';

interface ChatAssistantProps {
  sessionId: string;
  onTokensConsumed?: () => void;
  onSend?: () => void;
  renderMessageActions?: (message: Message) => React.ReactNode;
  documentsPath?: string;
}

export function ChatAssistant({
  sessionId,
  onTokensConsumed,
  onSend,
  renderMessageActions,
  documentsPath = '/documents',
}: ChatAssistantProps) {
  const info = getAppInfo(env.NEXT_PUBLIC_WEBAPP);

  const {
    messages,
    isLoading,
    isSending,
    isHistoryLoading,
    send: handleSend,
    stop,
    scrollToBottomRef,
  } = useChat(sessionId, onTokensConsumed, onSend);

  const selection = useSourceSelection(sessionId);

  const [isPanelOpen, setIsPanelOpen] = useState(false);

  let content: React.ReactNode;
  if (isHistoryLoading) {
    content = <MessageListSkeleton />;
  } else if (messages.length === 0) {
    content = (
      <EmptyState title={info.pageTitle} description={info.pageDescription} />
    );
  } else {
    content = (
      <MessageList
        messages={messages}
        scrollToBottomRef={scrollToBottomRef}
        renderMessageActions={renderMessageActions}
        sourcesForMessage={selection.sourcesForMessage}
      />
    );
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {content}

        <p className="text-muted-foreground px-4 pb-1 text-xs">
          Uses 1 token per message · {DISCLAIMER}
        </p>

        <div className="flex w-full items-center gap-2 px-4 pb-4">
          <SourcePickerButton
            selected={selection.selected}
            isEmptyScope={selection.isEmptyScope}
            isPanelOpen={isPanelOpen}
            onTogglePanel={() => setIsPanelOpen(!isPanelOpen)}
          />

          <MessageInput
            onSend={(text) => handleSend(text, selection.selectedIds)}
            isLoading={isLoading}
            placeholder="Type your message..."
            inputTestId="chat-input"
            buttonTestId="chat-send-button"
            spinnerTestId="chat-spinner"
          />
          {isSending && (
            <Button
              type="button"
              variant="outline"
              onClick={stop}
              aria-label="Stop generating"
              data-testid="chat-stop-button"
            >
              Stop
            </Button>
          )}
        </div>
      </div>

      {isPanelOpen && (
        <SourcePanel
          sources={selection.sources}
          isSelected={selection.isSelected}
          selectedCount={selection.selected.length}
          isEmptyScope={selection.isEmptyScope}
          hasNoSources={selection.hasNoSources}
          isLoading={selection.isLoadingSources}
          isTurnInFlight={isSending}
          onToggle={selection.toggle}
          onSelectAll={selection.selectAll}
          onClear={selection.clear}
          onCreate={selection.createSource}
          isCreating={selection.isCreating}
          documentsPath={documentsPath}
          onClose={() => setIsPanelOpen(false)}
        />
      )}
    </div>
  );
}
