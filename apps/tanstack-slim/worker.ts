// See packages/features/chat/docs/adr/0004-generation-worker-and-queue.md

import { createChatGenerationProcessor } from '@acme/chat/server';
import { createIngestProcessor } from '@acme/ingest/server';
import { logger } from '@acme/logger';
import { createWorker, QUEUE_NAMES } from '@acme/queue';

import { entitlements } from './src/server/deps';

const worker = createWorker(
  QUEUE_NAMES.GENERATION,
  createChatGenerationProcessor(entitlements),
);

const ingestWorker = createWorker(QUEUE_NAMES.INGEST, createIngestProcessor());

logger.info(
  { queue: QUEUE_NAMES.GENERATION, app: 'tanstack-slim' },
  'generation worker: online',
);
logger.info(
  { queue: QUEUE_NAMES.INGEST, app: 'tanstack-slim' },
  'ingest worker: online',
);

async function shutdown(signal: NodeJS.Signals) {
  logger.info({ signal }, 'workers: shutting down');
  await Promise.all([worker.close(), ingestWorker.close()]);
  // eslint-disable-next-line unicorn/no-process-exit
  process.exit(0);
}

process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGINT', () => void shutdown('SIGINT'));
