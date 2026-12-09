'use client';

import type { ReactNode } from 'react';

import { ChatTRPCProvider, clearChatPersistedCache } from '@acme/chat';
import {
  clearPersistedCache as clearFeedbackPersistedCache,
  FeedbackTRPCProvider,
} from '@acme/feedback';
import { useAuthStatus, useClearCacheOnLogout } from '@acme/hooks';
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
          <ClearCacheOnLogout />
          {children}
        </IngestTRPCProvider>
      </FeedbackTRPCProvider>
    </ChatTRPCProvider>
  );
}

// ADR 0036
function ClearCacheOnLogout() {
  const { isSignedIn } = useAuthStatus();
  useClearCacheOnLogout(isSignedIn, clearPersistedStores);
  return null;
}
