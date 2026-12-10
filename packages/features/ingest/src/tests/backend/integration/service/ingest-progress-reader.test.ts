import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { redis } from '@acme/redis';

import type { IngestProgressEntry } from '../../../../api/services/ingest-progress-stream';
import { ingestProgressKey } from '../../../../api/ingest-keys';
import {
  createIngestProgressWriter,
  tailIngestProgress,
} from '../../../../api/services/ingest-progress-stream';
import { cleanupTestData } from '../../utils/test-context';

const userId = 'user-1';
const DATA_SOURCE_ID = '11111111-1111-4111-8111-111111111111';
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate: () => boolean, timeoutMs = 2000) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timed out');
    await delay(10);
  }
}

async function drainFromCursor(
  cursor: { lastEventId?: string | null; sinceId?: string | null },
  until: number,
): Promise<IngestProgressEntry[]> {
  const controller = new AbortController();
  const safety = setTimeout(() => controller.abort(), 2000);
  const out: IngestProgressEntry[] = [];
  for await (const entry of tailIngestProgress(
    userId,
    cursor,
    controller.signal,
  )) {
    out.push(entry);
    if (out.length >= until) controller.abort();
  }
  clearTimeout(safety);
  return out;
}

describe('tailIngestProgress (integration)', () => {
  beforeEach(async () => {
    await cleanupTestData();
  });
  afterEach(async () => {
    await cleanupTestData();
  });

  it('re-emits the full per-file stage sequence in order', async () => {
    const writer = createIngestProgressWriter(userId, {
      jobId: 'job-1',
      dataSourceId: DATA_SOURCE_ID,
    });
    await writer.queued('u1', 'a.pdf');
    await writer.stage('u1', 'a.pdf', 'parsing');
    await writer.stage('u1', 'a.pdf', 'embedding');
    await writer.done('u1', 'a.pdf');
    await writer.failed('u2', 'b.pdf', 'bad file');

    const out = await drainFromCursor({ sinceId: '0-0' }, 5);

    expect(out.map((entry) => entry.event.stage)).toEqual([
      'queued',
      'parsing',
      'embedding',
      'done',
      'failed',
    ]);
    expect(out[4]?.event).toMatchObject({
      stage: 'failed',
      uploadId: 'u2',
      filename: 'b.pdf',
      error: 'bad file',
    });
  });

  it('stamps a rolling TTL on every append (never persists forever)', async () => {
    const writer = createIngestProgressWriter(userId, {
      jobId: 'job-ttl',
      dataSourceId: DATA_SOURCE_ID,
    });
    await writer.queued('u1', 'a.pdf');

    const ttl = await redis.ttl(ingestProgressKey(userId));
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(3600);
  });

  it('rolls a decayed TTL back up on the next append', async () => {
    const key = ingestProgressKey(userId);
    const writer = createIngestProgressWriter(userId, {
      jobId: 'job-roll',
      dataSourceId: DATA_SOURCE_ID,
    });
    await writer.queued('u1', 'a.pdf');

    await redis.expire(key, 5);
    expect(await redis.ttl(key)).toBeLessThanOrEqual(5);

    await writer.stage('u1', 'a.pdf', 'parsing');
    expect(await redis.ttl(key)).toBeGreaterThan(5);
  });

  it('resumes strictly after lastEventId on a transient reconnect', async () => {
    const writer = createIngestProgressWriter(userId, {
      jobId: 'job-r',
      dataSourceId: DATA_SOURCE_ID,
    });
    await writer.queued('u1', 'a.pdf');
    await writer.stage('u1', 'a.pdf', 'parsing');

    const first = await drainFromCursor({ sinceId: '0-0' }, 2);
    expect(first).toHaveLength(2);
    const lastId = first[1]?.id ?? null;

    await writer.stage('u1', 'a.pdf', 'embedding');
    await writer.done('u1', 'a.pdf');

    const resumed = await drainFromCursor(
      { lastEventId: lastId, sinceId: '0-0' },
      2,
    );
    expect(resumed.map((entry) => entry.event.stage)).toEqual([
      'embedding',
      'done',
    ]);
  });

  it('a fresh mount resumes strictly after the snapshot lastId', async () => {
    const writer = createIngestProgressWriter(userId, {
      jobId: 'job-s',
      dataSourceId: DATA_SOURCE_ID,
    });
    await writer.queued('u1', 'a.pdf');
    await writer.stage('u1', 'a.pdf', 'parsing');

    const entries = await redis.xRange(ingestProgressKey(userId), '-', '+');
    const lastId = entries.at(-1)?.[0] ?? '0-0';

    await writer.stage('u1', 'a.pdf', 'embedding');
    await writer.done('u1', 'a.pdf');

    const resumed = await drainFromCursor({ sinceId: lastId }, 2);
    expect(resumed.map((entry) => entry.event.stage)).toEqual([
      'embedding',
      'done',
    ]);
  });

  it('is immune to app-clock skew — a future Date.now() no longer drops events', async () => {
    const skew = vi
      .spyOn(Date, 'now')
      .mockReturnValue(Date.now() + 60 * 60 * 1000);

    const controller = new AbortController();
    const out: IngestProgressEntry[] = [];
    const drained = (async () => {
      for await (const entry of tailIngestProgress(
        userId,
        { sinceId: '0-0' },
        controller.signal,
      )) {
        out.push(entry);
      }
    })();

    const writer = createIngestProgressWriter(userId, {
      jobId: 'job-skew',
      dataSourceId: DATA_SOURCE_ID,
    });
    await writer.queued('u1', 'a.pdf');
    await writer.done('u1', 'a.pdf');

    await waitFor(() => out.length >= 2);
    controller.abort();
    await drained;
    skew.mockRestore();

    expect(out.map((entry) => entry.event.stage)).toEqual(['queued', 'done']);
  });
});
