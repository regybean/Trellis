import type { StreamCodec, StreamEntry } from '@acme/redis';
import { createDurableStream, HEAD_CURSOR } from '@acme/redis';

import type { IngestProgressEvent } from '../schemas/ingest-progress-schema';
import { env } from '../../env';
import { ingestProgressKey } from '../ingest-keys';
import { ingestProgressEventSchema } from '../schemas/ingest-progress-schema';

export function encodeProgress(event: IngestProgressEvent) {
  const fields: Record<string, string> = {
    jobId: event.jobId,
    dataSourceId: event.dataSourceId,
    uploadId: event.uploadId,
    filename: event.filename,
    stage: event.stage,
  };
  if (event.stage === 'failed') fields.error = event.error;
  return fields;
}

export const decodeProgress = (fields: Record<string, string>) =>
  ingestProgressEventSchema.parse(fields);

const codec: StreamCodec<IngestProgressEvent> = {
  encode: encodeProgress,
  decode: decodeProgress,
};

export const ingestProgressStream = (userId: string) =>
  createDurableStream<IngestProgressEvent>({
    key: ingestProgressKey(userId),
    ttlSeconds: env.INGEST_PROGRESS_TTL_SECONDS,
    codec,
  });

export function createIngestProgressWriter(
  userId: string,
  { jobId, dataSourceId }: { jobId: string; dataSourceId: string },
) {
  const stream = ingestProgressStream(userId);
  const write = (event: IngestProgressEvent) => stream.write(event);
  const identity = { jobId, dataSourceId };

  return {
    queued: (uploadId: string, filename: string) =>
      write({ ...identity, uploadId, filename, stage: 'queued' }),
    stage: (
      uploadId: string,
      filename: string,
      stage: 'parsing' | 'embedding',
    ) => write({ ...identity, uploadId, filename, stage }),
    done: (uploadId: string, filename: string) =>
      write({ ...identity, uploadId, filename, stage: 'done' }),
    failed: (uploadId: string, filename: string, error: string) =>
      write({ ...identity, uploadId, filename, stage: 'failed', error }),
  };
}

export type IngestProgressEntry = StreamEntry<IngestProgressEvent>;

export function tailIngestProgress(
  userId: string,
  cursor: { lastEventId?: string | null; sinceId?: string | null },
  signal?: AbortSignal,
) {
  const seed = cursor.lastEventId ?? cursor.sinceId ?? HEAD_CURSOR;
  return ingestProgressStream(userId).tail(seed, {
    pollMinMs: env.INGEST_PROGRESS_POLL_MIN_MS,
    pollMaxMs: env.INGEST_PROGRESS_POLL_MAX_MS,
    signal,
  });
}
