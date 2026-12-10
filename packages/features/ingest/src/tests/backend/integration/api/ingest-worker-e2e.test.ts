import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createWorker, QUEUE_NAMES } from '@acme/queue';
import {
  createDataSource,
  deleteDataSource,
  listDocuments,
} from '@acme/rag/server';

import type { IngestJob } from '../../../../api/services/ingest-queue';
import type { TestContextOptions } from '../../utils/test-context';
import { appRouter } from '../../../../api/root';
import { createIngestProcessor } from '../../../../api/services/ingest-processor';
import { ingestProgressStream } from '../../../../api/services/ingest-progress-stream';
import { _ingestQueue } from '../../../../api/services/ingest-queue';
import { createTestContext } from '../../utils/test-context';

const callerOpts: TestContextOptions = {
  userId: 'user-ingest-e2e',
  role: 'user',
};

let dataSourceId: string;
let worker: ReturnType<typeof createWorker<IngestJob>>;

describe('ingest worker (end-to-end via BullMQ)', () => {
  beforeAll(async () => {
    await _ingestQueue.obliterate({ force: true });
    worker = createWorker<IngestJob>(
      QUEUE_NAMES.INGEST,
      createIngestProcessor(),
    );
    dataSourceId = crypto.randomUUID();
    await createDataSource({
      ownerId: callerOpts.userId,
      id: dataSourceId,
      name: `E2E ${dataSourceId}`,
    });
  });

  afterAll(async () => {
    await worker.close();
    await _ingestQueue.obliterate({ force: true });
    await deleteDataSource({ ownerId: callerOpts.userId, id: dataSourceId });
  });

  beforeEach(async () => {
    await _ingestQueue.obliterate({ force: true });
  });

  it('drains a started Job: file indexed, progress reaches done', async () => {
    const filename = `e2e-${crypto.randomUUID()}.txt`;
    const caller = appRouter.createCaller(createTestContext(callerOpts));

    const { jobId, uploads } = await caller.documents.getPresignedUploadUrls({
      dataSourceId,
      files: [{ filename, contentType: 'text/plain' }],
    });

    const drained = new Promise<void>((resolve, reject) => {
      worker.on('completed', (job) => {
        if (job.id === jobId) resolve();
      });
      worker.on('failed', (job, err) => {
        if (job?.id === jobId) reject(err);
      });
    });

    const result = await caller.documents.startIngestJob({
      jobId,
      dataSourceId,
      uploads: uploads.map((u) => ({
        uploadId: u.uploadId,
        filename: u.filename,
        s3Key: u.s3Key,
      })),
    });
    expect(result).toEqual({ jobId });

    await drained;

    const entries = await ingestProgressStream(callerOpts.userId).read();
    const stages = entries.map((entry) => entry.event.stage);
    expect(stages.at(-1)).toBe('done');

    const docs = await listDocuments({
      ownerId: callerOpts.userId,
      dataSourceId,
    });
    expect(docs.find((d) => d.filename === filename)?.count).toBeGreaterThan(0);
  }, 30_000);
});
