import { createFileRoute } from '@tanstack/react-router';

import { ConversationView } from '@acme/chat';

export const Route = createFileRoute('/chat-assistant')({
  component: ChatRoute,
});

function ChatRoute() {
  return (
    <div className="h-[calc(100vh-4rem)]">
      <ConversationView />
    </div>
  );
}
