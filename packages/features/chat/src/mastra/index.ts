import { Mastra } from '@mastra/core/mastra';

import { pgVector, postgresStore } from '@acme/rag';

import { chatAgent } from '../api/services/chat-agent';

export const mastra: Mastra = new Mastra({
  agents: { chat: chatAgent },
  vectors: { pgVector },
  storage: postgresStore,
});
