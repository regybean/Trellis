'use client';

import type React from 'react';
import { useSyncExternalStore } from 'react';
import { Bot, User } from 'lucide-react';

import { Avatar, MarkdownContent } from '@acme/ui';

import type { Message } from '../api/schemas/message-schema';
import type { RecordedSources } from '../api/schemas/message-source-schema';
import AnimatedEllipsis from '../components/animated-ellipsis';
import { MessageSources } from './message-sources';

const noop = () => {
  // Nothing to subscribe to: the value flips exactly once, at hydration.
};
const subscribe = () => noop;
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;
const useIsHydrated = () =>
  useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);

function ClientMessageTime({ timestamp }: { timestamp?: Date }) {
  const hydrated = useIsHydrated();
  const displayTime =
    hydrated && timestamp ? timestamp.toLocaleTimeString() : '';
  return <p className="mt-1 text-right text-xs text-inherit">{displayTime}</p>;
}

export default function MessageItem({
  message,
  renderMessageActions,
  sourcesForMessage,
}: {
  message: Message;
  renderMessageActions?: (message: Message) => React.ReactNode;
  sourcesForMessage?: (messageId: string) => RecordedSources | undefined;
}) {
  const isUser = message.role === 'user';
  const justify = isUser ? 'justify-end' : 'justify-start';
  const direction = isUser ? 'flex-row-reverse' : 'flex-row';
  const bubbleBase = `rounded-lg p-3 ${
    isUser ? 'bg-primary text-white' : 'bg-muted text-foreground'
  }`;
  const testId = isUser ? 'user-message' : 'bot-message';

  let messageContent;

  if (message.error) {
    messageContent = (
      <div
        className="border-destructive text-destructive-foreground bg-destructive/10 mx-2 rounded-lg p-3"
        data-testid="message-error"
        data-error="true"
      >
        <MarkdownContent content={message.text} />
      </div>
    );
  } else if (message.loading) {
    messageContent = (
      <div
        className="flex w-full flex-col items-center"
        data-testid="ai-loading-ellipsis"
      >
        <div className="my-2">
          <AnimatedEllipsis />
        </div>
      </div>
    );
  } else {
    // See ../../docs/adr/0007-message-actions-render-slot.md
    const settledAssistantId = isUser ? undefined : message.id;

    messageContent = (
      <div className="mx-2 min-w-0">
        <div className={bubbleBase} data-testid={testId}>
          <MarkdownContent
            content={message.text}
            className={isUser ? 'text-white' : undefined}
          />
          <ClientMessageTime timestamp={message.timestamp} />
        </div>

        {settledAssistantId && (
          <MessageFooter
            actions={renderMessageActions?.(message)}
            recorded={sourcesForMessage?.(settledAssistantId)}
          />
        )}
      </div>
    );
  }

  return (
    <div
      className={`group flex ${justify} mb-4`}
      data-testid={`message-${message.id}`}
    >
      <div className={`flex ${direction} max-w-[80%] items-start`}>
        <Avatar className="bg-muted flex h-9 w-9 shrink-0 items-center justify-center">
          {isUser ? <User className="h-6 w-6" /> : <Bot className="h-6 w-6" />}
        </Avatar>
        {messageContent}
      </div>
    </div>
  );
}

function MessageFooter({
  actions,
  recorded,
}: {
  actions: React.ReactNode;
  recorded: RecordedSources | undefined;
}) {
  const hasSources = recorded !== undefined && recorded.length > 0;
  if (!actions && !hasSources) return null;

  return (
    <div className="mt-1 flex items-center gap-3">
      {actions}
      {recorded && <MessageSources sources={recorded} />}
    </div>
  );
}
