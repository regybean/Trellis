import { describe, expect, it } from 'vitest';

import type { IngestProgressEvent } from '../../../api/schemas/ingest-progress-schema';
import type {
  ProgressEvent,
  ProgressState,
} from '../../../hooks/ingest-progress-reducer';
import {
  deriveCompletedJobIds,
  deriveFiles,
  deriveSummary,
  ingestProgressReducer,
  initialProgressState,
} from '../../../hooks/ingest-progress-reducer';

const runFrom = (
  events: ProgressEvent[],
  start: ProgressState = initialProgressState,
): ProgressState => {
  let state = start;
  for (const event of events) state = ingestProgressReducer(state, event);
  return state;
};

const run = (events: ProgressEvent[]) => runFrom(events);

const DATA_SOURCE_ID = '11111111-1111-4111-8111-111111111111';

const presigned = (
  jobId: string,
  uploads: { uploadId: string; filename: string }[],
): ProgressEvent => ({
  type: 'presigned',
  jobId,
  dataSourceId: DATA_SOURCE_ID,
  uploads,
});

const server = (
  uploadId: string,
  stage: IngestProgressEvent['stage'],
  opts: { jobId?: string; filename?: string; error?: string } = {},
): ProgressEvent => {
  const jobId = opts.jobId ?? 'job-1';
  const filename = opts.filename ?? `${uploadId}.pdf`;
  const identity = {
    type: 'serverStage',
    jobId,
    dataSourceId: DATA_SOURCE_ID,
    uploadId,
    filename,
  } as const;
  return stage === 'failed'
    ? { ...identity, stage: 'failed', error: opts.error ?? 'err' }
    : { ...identity, stage };
};

const wire = (
  uploadId: string,
  stage: IngestProgressEvent['stage'],
  opts: { jobId?: string; filename?: string; error?: string } = {},
): IngestProgressEvent => {
  const identity = {
    jobId: opts.jobId ?? 'job-old',
    dataSourceId: DATA_SOURCE_ID,
    uploadId,
    filename: opts.filename ?? `${uploadId}.pdf`,
  };
  return stage === 'failed'
    ? { ...identity, stage: 'failed', error: opts.error ?? 'e' }
    : { ...identity, stage };
};

describe('ingestProgressReducer', () => {
  it('seeds one uploading record per file in submission order', () => {
    const state = run([
      presigned('job-1', [
        { uploadId: 'a', filename: 'a.pdf' },
        { uploadId: 'b', filename: 'b.pdf' },
      ]),
    ]);

    const files = deriveFiles(state);
    expect(files.map((f) => f.uploadId)).toEqual(['a', 'b']);
    expect(files.every((f) => f.stage === 'uploading')).toBe(true);
    expect(files[0]?.jobId).toBe('job-1');
  });

  it('is idempotent on a re-dispatched presign (no duplicate rows)', () => {
    const seed = presigned('job-1', [{ uploadId: 'a', filename: 'a.pdf' }]);
    const state = run([seed, seed]);
    expect(deriveFiles(state)).toHaveLength(1);
  });

  it('advances a record only when the stage rank is strictly greater', () => {
    const state = run([
      presigned('job-1', [{ uploadId: 'a', filename: 'a.pdf' }]),
      { type: 'enqueued', uploadIds: ['a'] },
      server('a', 'parsing'),
    ]);
    expect(deriveFiles(state)[0]?.stage).toBe('parsing');
  });

  it('ignores a lower/equal-rank server stage (no regression)', () => {
    const state = run([
      presigned('job-1', [{ uploadId: 'a', filename: 'a.pdf' }]),
      server('a', 'embedding'),
      server('a', 'parsing'),
      server('a', 'embedding'),
    ]);
    expect(deriveFiles(state)[0]?.stage).toBe('embedding');
  });

  it('treats optimistic-queued vs real-queued as a no-op overlap', () => {
    const state = run([
      presigned('job-1', [{ uploadId: 'a', filename: 'a.pdf' }]),
      { type: 'enqueued', uploadIds: ['a'] },
      server('a', 'queued'),
    ]);
    expect(deriveFiles(state)[0]?.stage).toBe('queued');
  });

  it('makes failed absorbing — no later stage revives it', () => {
    const state = run([
      presigned('job-1', [{ uploadId: 'a', filename: 'a.pdf' }]),
      server('a', 'failed', { error: 'boom' }),
      server('a', 'embedding'),
      server('a', 'done'),
    ]);
    const file = deriveFiles(state)[0];
    expect(file?.stage).toBe('failed');
    if (file?.stage === 'failed') expect(file.error).toBe('boom');
  });

  it('does not let a stray failure override a done record', () => {
    const state = run([
      presigned('job-1', [{ uploadId: 'a', filename: 'a.pdf' }]),
      server('a', 'done'),
      server('a', 'failed', { error: 'late' }),
    ]);
    expect(deriveFiles(state)[0]?.stage).toBe('done');
  });

  it('seeds a row from a live server stage for an unknown uploadId', () => {
    const state = run([server('x', 'parsing', { filename: 'x.pdf' })]);
    const file = deriveFiles(state)[0];
    expect(file).toMatchObject({
      uploadId: 'x',
      filename: 'x.pdf',
      jobId: 'job-1',
      stage: 'parsing',
    });
  });

  it('ignores unknown-uploadId for local events (only server stages seed)', () => {
    const base = run([
      presigned('job-1', [{ uploadId: 'a', filename: 'a.pdf' }]),
    ]);
    const events: ProgressEvent[] = [
      { type: 'putFailed', uploadId: 'ghost', error: 'x' },
      { type: 'enqueued', uploadIds: ['ghost'] },
      { type: 'enqueueFailed', uploadIds: ['ghost'], error: 'x' },
    ];
    const state = runFrom(events, base);
    expect(state).toBe(base);
    expect(deriveFiles(state).map((f) => f.uploadId)).toEqual(['a']);
  });

  it('fails a file on putFailed (in-list, carries the error)', () => {
    const state = run([
      presigned('job-1', [{ uploadId: 'a', filename: 'a.pdf' }]),
      { type: 'putFailed', uploadId: 'a', error: 'network' },
    ]);
    const file = deriveFiles(state)[0];
    expect(file?.stage).toBe('failed');
    if (file?.stage === 'failed') expect(file.error).toBe('network');
  });

  it('fails the whole batch on enqueueFailed (no stranded uploading rows)', () => {
    const state = run([
      presigned('job-1', [
        { uploadId: 'a', filename: 'a.pdf' },
        { uploadId: 'b', filename: 'b.pdf' },
      ]),
      { type: 'enqueueFailed', uploadIds: ['a', 'b'], error: 'enqueue down' },
    ]);
    expect(deriveFiles(state).every((f) => f.stage === 'failed')).toBe(true);
  });

  describe('hydrate (cold-mount snapshot seed)', () => {
    it('seeds in-flight + failed rows from the snapshot in order', () => {
      const state = run([
        {
          type: 'hydrate',
          uploads: [
            wire('u1', 'parsing'),
            wire('u2', 'failed', { error: 'x' }),
          ],
        },
      ]);
      const files = deriveFiles(state);
      expect(files.map((f) => f.uploadId)).toEqual(['u1', 'u2']);
      expect(files[0]?.stage).toBe('parsing');
      expect(files[1]).toMatchObject({ stage: 'failed', error: 'x' });
    });

    it('merges forward-only onto a row this mount already authored', () => {
      const state = run([
        presigned('job-old', [{ uploadId: 'u1', filename: 'u1.pdf' }]),
        { type: 'enqueued', uploadIds: ['u1'] },
        { type: 'hydrate', uploads: [wire('u1', 'parsing')] },
      ]);
      expect(deriveFiles(state)).toHaveLength(1);
      expect(deriveFiles(state)[0]?.stage).toBe('parsing');
    });

    it('never regresses a row that is already further along', () => {
      const state = run([
        server('u1', 'embedding', { jobId: 'job-old', filename: 'u1.pdf' }),
        { type: 'hydrate', uploads: [wire('u1', 'queued')] },
      ]);
      expect(deriveFiles(state)[0]?.stage).toBe('embedding');
    });
  });

  describe('retire (de-duplicate completed files)', () => {
    it('drops done rows of the named jobs, keeps failed + other jobs', () => {
      const state = run([
        presigned('job-1', [
          { uploadId: 'a', filename: 'a.pdf' },
          { uploadId: 'b', filename: 'b.pdf' },
        ]),
        presigned('job-2', [{ uploadId: 'c', filename: 'c.pdf' }]),
        server('a', 'done'),
        server('b', 'failed', { error: 'x' }),
        server('c', 'done', { jobId: 'job-2' }),
        { type: 'retire', jobIds: ['job-1'] },
      ]);
      const files = deriveFiles(state);
      expect(files.map((f) => f.uploadId)).toEqual(['b', 'c']);
      expect(files.find((f) => f.uploadId === 'b')?.stage).toBe('failed');
    });

    it('is a same-reference no-op when nothing matches', () => {
      const base = run([
        presigned('job-1', [{ uploadId: 'a', filename: 'a.pdf' }]),
        server('a', 'parsing'),
      ]);
      const state = ingestProgressReducer(base, {
        type: 'retire',
        jobIds: ['job-1'],
      });
      expect(state).toBe(base);
    });
  });

  describe('deriveSummary', () => {
    it('counts succeeded/failed/inProgress and flags completion', () => {
      const state = run([
        presigned('job-1', [
          { uploadId: 'a', filename: 'a.pdf' },
          { uploadId: 'b', filename: 'b.pdf' },
          { uploadId: 'c', filename: 'c.pdf' },
        ]),
        server('a', 'done'),
        server('b', 'failed', { error: 'x' }),
      ]);
      const summary = deriveSummary(deriveFiles(state));
      expect(summary).toEqual({
        total: 3,
        succeeded: 1,
        failed: 1,
        inProgress: 1,
        isComplete: false,
      });
    });

    it('isComplete only once every file is terminal', () => {
      const state = run([
        presigned('job-1', [{ uploadId: 'a', filename: 'a.pdf' }]),
        server('a', 'done'),
      ]);
      expect(deriveSummary(deriveFiles(state)).isComplete).toBe(true);
    });

    it('is not complete with zero files', () => {
      expect(deriveSummary([]).isComplete).toBe(false);
    });
  });

  describe('deriveCompletedJobIds', () => {
    it('includes a job only when all its uploads are terminal', () => {
      const state = run([
        presigned('job-1', [
          { uploadId: 'a', filename: 'a.pdf' },
          { uploadId: 'b', filename: 'b.pdf' },
        ]),
        presigned('job-2', [{ uploadId: 'c', filename: 'c.pdf' }]),
        server('a', 'done'),
        server('c', 'failed', { jobId: 'job-2', error: 'x' }),
      ]);
      const completed = deriveCompletedJobIds(deriveFiles(state));
      expect([...completed]).toEqual(['job-2']);
    });

    it('marks a job complete once its last upload settles', () => {
      const state = run([
        presigned('job-1', [
          { uploadId: 'a', filename: 'a.pdf' },
          { uploadId: 'b', filename: 'b.pdf' },
        ]),
        server('a', 'done'),
        server('b', 'failed', { error: 'x' }),
      ]);
      expect([...deriveCompletedJobIds(deriveFiles(state))]).toEqual(['job-1']);
    });
  });
});
