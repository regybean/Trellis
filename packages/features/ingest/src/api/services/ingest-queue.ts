import { createQueue, QUEUE_NAMES } from '@acme/queue';

import { env } from '../../env';

export interface IngestJob {
  jobId: string;
  userId: string;
  dataSourceId: string;
  uploads: { uploadId: string; filename: string; s3Key: string }[];
}

const ingestQueue = createQueue<IngestJob>(QUEUE_NAMES.INGEST);

export const enqueueIngestJob = (job: IngestJob) =>
  ingestQueue.add('ingest', job, {
    jobId: job.jobId,
    removeOnComplete: env.QUEUE_REMOVE_ON_COMPLETE,
    removeOnFail: env.QUEUE_REMOVE_ON_FAIL,
  });

export const _ingestQueue = ingestQueue;
