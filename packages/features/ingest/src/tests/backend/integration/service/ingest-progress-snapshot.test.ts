import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { redis } from '@acme/redis';

import { ingestProgressKey } from '../../../../api/ingest-keys';
import { readProgressSnapshot } from '../../../../api/services/ingest-progress-snapshot';
import { createIngestProgressWriter } from '../../../../api/services/ingest-progress-stream';
import { cleanupTestData } from '../../utils/test-context';

const userId = 'user-1';
const DATA_SOURCE_ID = '11111111-1111-4111-8111-111111111111';

describe('readProgressSnapshot (integration)', () => {
  beforeEach(async () => {
    await cleanupTestData();
  });
  afterEach(async () => {
    await cleanupTestData();
  });

  it('is empty with a head cursor when the stream does not exist', async () => {
    const snapshot = await readProgressSnapshot(userId);
    expect(snapshot.uploads).toEqual([]);
    expect(snapshot.lastId).toBe('0-0');
  });

  it('folds to the latest stage per Upload and drops done', async () => {
    const writer = createIngestProgressWriter(userId, {
      jobId: 'job-1',
      dataSourceId: DATA_SOURCE_ID,
    });
    await writer.queued('u1', 'a.pdf');
    await writer.stage('u1', 'a.pdf', 'parsing');
    await writer.stage('u1', 'a.pdf', 'embedding');
    await writer.done('u1', 'a.pdf');
    await writer.queued('u2', 'b.pdf');
    await writer.stage('u2', 'b.pdf', 'parsing');
    await writer.failed('u3', 'c.pdf', 'bad file');

    const snapshot = await readProgressSnapshot(userId);

    const byId = new Map(snapshot.uploads.map((u) => [u.uploadId, u]));
    expect([...byId.keys()].toSorted((a, b) => a.localeCompare(b))).toEqual([
      'u2',
      'u3',
    ]);
    expect(byId.get('u2')).toMatchObject({
      stage: 'parsing',
      filename: 'b.pdf',
    });
    expect(byId.get('u3')).toMatchObject({
      stage: 'failed',
      error: 'bad file',
    });

    const entries = await redis.xRange(ingestProgressKey(userId), '-', '+');
    expect(snapshot.lastId).toBe(entries.at(-1)?.[0]);
  });

  it('drops a Job whose every Upload is done (nothing to re-seed)', async () => {
    const writer = createIngestProgressWriter(userId, {
      jobId: 'job-done',
      dataSourceId: DATA_SOURCE_ID,
    });
    await writer.queued('u1', 'a.pdf');
    await writer.done('u1', 'a.pdf');
    await writer.queued('u2', 'b.pdf');
    await writer.done('u2', 'b.pdf');

    const snapshot = await readProgressSnapshot(userId);
    expect(snapshot.uploads).toEqual([]);
    expect(snapshot.lastId).not.toBe('0-0');
  });
});
