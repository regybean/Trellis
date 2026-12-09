import { Memory } from '@mastra/memory';

import { titleModel } from '@acme/models';

import { env } from './env';
import { postgresStore } from './storage';

export const memory = new Memory({
  storage: postgresStore,
  vector: false,
  options: {
    lastMessages: env.MEMORY_LAST_MESSAGES,
    semanticRecall: env.MEMORY_SEMANTIC_RECALL,
    generateTitle: {
      model: titleModel,
      instructions: `Generate a concise, descriptive title (max ${env.MEMORY_TITLE_WORD_CAP} words) for this conversation based on the first user message. Use plain text with no quotes or trailing punctuation.`,
    },
  },
});
