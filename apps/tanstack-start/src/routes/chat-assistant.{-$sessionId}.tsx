import { createFileRoute, redirect } from '@tanstack/react-router';

import { ChatView } from '../components/chat-view';
import { getAuthState } from '../lib/auth';
import { redirectToSignIn } from '../lib/auth-redirect';

export const Route = createFileRoute('/chat-assistant/{-$sessionId}')({
  beforeLoad: async ({ location }) => {
    const { userId } = await getAuthState();
    if (!userId) {
      throw redirect(redirectToSignIn(location.href));
    }
  },
  component: ChatRoute,
});

function ChatRoute() {
  const { sessionId } = Route.useParams();
  return <ChatView initialSessionId={sessionId} />;
}
