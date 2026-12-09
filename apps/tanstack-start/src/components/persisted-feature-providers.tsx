import type { ReactNode } from 'react';

import { ChatTRPCProvider, clearChatPersistedCache } from '@acme/chat';
import {
  clearPersistedCache as clearFeedbackPersistedCache,
  FeedbackTRPCProvider,
} from '@acme/feedback';
import { useClearCacheOnLogout } from '@acme/hooks';
import { clearIngestPersistedCache, IngestTRPCProvider } from '@acme/ingest';

const clearPersistedStores = async () => {
  await Promise.all([
    clearChatPersistedCache(),
    clearFeedbackPersistedCache(),
    clearIngestPersistedCache(),
  ]);
};

// @acme/hooks ADR 0001
export function PersistedFeatureProviders({
  scopeKey,
  children,
}: {
  scopeKey?: string;
  children: ReactNode;
}) {
  return (
    <ChatTRPCProvider scopeKey={scopeKey}>
      <FeedbackTRPCProvider scopeKey={scopeKey}>
        <IngestTRPCProvider scopeKey={scopeKey}>
          <ClearCacheOnLogout isSignedIn={Boolean(scopeKey)} />
          {children}
        </IngestTRPCProvider>
      </FeedbackTRPCProvider>
    </ChatTRPCProvider>
  );
}

// ADR 0036
function ClearCacheOnLogout({ isSignedIn }: { isSignedIn: boolean }) {
  useClearCacheOnLogout(isSignedIn, clearPersistedStores);
  return null;
}
