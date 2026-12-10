'use client';

import { useParams } from 'next/navigation';

import { ChatView } from '../chat-view';

function ChatSessionPage() {
  const params = useParams<{ sessionId?: string[] }>();
  return <ChatView initialSessionId={params.sessionId?.[0]} />;
}
export default ChatSessionPage;
