import pLimit from 'p-limit';

import type { Job } from '@acme/queue';
import type { UploadScope } from '@acme/rag/server';
import { logger } from '@acme/logger';
import { DocumentParseError, uploadDoc } from '@acme/rag/server';

import type { JobFailure } from './ingest-notify';
import type { IngestJob } from './ingest-queue';
import { env } from '../../env';
import { deleteFilesFromS3, downloadFileFromS3 } from '../../utils/s3-client';
import { notifyJobComplete } from './ingest-notify';
import { createIngestProgressWriter } from './ingest-progress-stream';

type UploadOutcome =
  | { ok: true; uploadId: string; filename: string }
  | { ok: false; uploadId: string; filename: string; error: string };

type ProgressWriter = ReturnType<typeof createIngestProgressWriter>;

async function processUpload(
  writer: ProgressWriter,
  scope: UploadScope,
  upload: IngestJob['uploads'][number],
) {
  const { uploadId, filename, s3Key } = upload;
  try {
    const { buffer, contentType } = await downloadFileFromS3(s3Key);
    const file = new File([buffer], filename, { type: contentType });

    await uploadDoc(file, scope, {
      onStage: (stage) => writer.stage(uploadId, filename, stage),
    });

    await writer.done(uploadId, filename);
    return { ok: true, uploadId, filename } satisfies UploadOutcome;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await writer.failed(uploadId, filename, message);

    if (error instanceof DocumentParseError) {
      return {
        ok: false,
        uploadId,
        filename,
        error: message,
      } satisfies UploadOutcome;
    }
    throw error;
  }
}

async function runIngestJob(job: Job<IngestJob>) {
  const { jobId, userId, dataSourceId, uploads } = job.data;
  const writer = createIngestProgressWriter(userId, { jobId, dataSourceId });
  const scope: UploadScope = { ownerId: userId, dataSourceId };
  const limit = pLimit(env.INGEST_CONCURRENCY);

  logger.info(
    { jobId, userId, dataSourceId, total: uploads.length },
    'ingest worker: starting',
  );

  for (const u of uploads) await writer.queued(u.uploadId, u.filename);

  const results = await Promise.allSettled(
    uploads.map((u) => limit(() => processUpload(writer, scope, u))),
  );

  const rejected = results.find((r) => r.status === 'rejected');
  if (rejected?.status === 'rejected') {
    logger.error(
      { jobId, err: rejected.reason },
      'ingest worker: infra failure — job failed',
    );
    throw rejected.reason;
  }

  const failed: JobFailure[] = [];
  let succeeded = 0;
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    const outcome = result.value;
    if (outcome.ok) {
      succeeded += 1;
    } else {
      failed.push({
        uploadId: outcome.uploadId,
        filename: outcome.filename,
        error: outcome.error,
      });
    }
  }

  await notifyJobComplete(userId, {
    jobId,
    total: uploads.length,
    succeeded,
    failed,
  });

  await deleteFilesFromS3(uploads.map((u) => u.s3Key)).catch((error: unknown) =>
    logger.warn({ jobId, error }, 'ingest worker: S3 cleanup failed'),
  );

  logger.info(
    { jobId, succeeded, failed: failed.length },
    'ingest worker: done',
  );
}

export function createIngestProcessor() {
  return async function ingestProcessor(job: Job<IngestJob>) {
    return runIngestJob(job);
  };
}
