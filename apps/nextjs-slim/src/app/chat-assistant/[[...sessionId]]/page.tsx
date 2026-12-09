'use client';

import { useParams } from 'next/navigation';

import { ConversationView } from '@acme/chat';

function ChatSessionPage() {
  const params = useParams<{ sessionId?: string[] }>();
  return (
    <div className="bg-muted h-full">
      <ConversationView initialSessionId={params.sessionId?.[0]} />
    </div>
  );
}
export default ChatSessionPage;
