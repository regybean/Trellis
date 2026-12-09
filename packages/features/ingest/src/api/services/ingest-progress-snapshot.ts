import { HEAD_CURSOR } from '@acme/redis';

import type { IngestProgressEvent } from '../schemas/ingest-progress-schema';
import { ingestProgressStream } from './ingest-progress-stream';

export interface ProgressSnapshot {
  uploads: IngestProgressEvent[];
  lastId: string;
}

export async function readProgressSnapshot(userId: string) {
  const entries = await ingestProgressStream(userId).read();

  const latest = new Map<string, IngestProgressEvent>();
  let lastId = HEAD_CURSOR;
  for (const { id, event } of entries) {
    lastId = id;
    latest.set(event.uploadId, event);
  }

  const uploads = [...latest.values()].filter(
    (event) => event.stage !== 'done',
  );
  return { uploads, lastId } satisfies ProgressSnapshot;
}
