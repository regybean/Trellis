import type {
  IngestProgressEvent,
  IngestStage,
} from '../api/schemas/ingest-progress-schema';

export type Stage = IngestStage | 'uploading';

interface PerFileBase {
  jobId: string;
  dataSourceId: string;
  uploadId: string;
  filename: string;
}
export type PerFileProgress = PerFileBase &
  ({ stage: Exclude<Stage, 'failed'> } | { stage: 'failed'; error: string });

export const STAGE_RANK: Record<Exclude<Stage, 'failed'>, number> = {
  uploading: 0,
  queued: 1,
  parsing: 2,
  embedding: 3,
  done: 4,
};

export interface ProgressState {
  byId: Record<string, PerFileProgress>;
  order: string[];
}

export const initialProgressState: ProgressState = { byId: {}, order: [] };

export type ProgressEvent =
  | { type: 'hydrate'; uploads: IngestProgressEvent[] }
  | {
      type: 'presigned';
      jobId: string;
      dataSourceId: string;
      uploads: { uploadId: string; filename: string }[];
    }
  | { type: 'putFailed'; uploadId: string; error: string }
  | { type: 'enqueued'; uploadIds: string[] }
  | { type: 'enqueueFailed'; uploadIds: string[]; error: string }
  | { type: 'retire'; jobIds: string[] }
  | ({
      type: 'serverStage';
      jobId: string;
      dataSourceId: string;
      uploadId: string;
      filename: string;
    } & (
      | { stage: Exclude<IngestStage, 'failed'> }
      | { stage: 'failed'; error: string }
    ));

function advance(
  record: PerFileProgress,
  stage: Exclude<Stage, 'failed'>,
): PerFileProgress {
  if (record.stage === 'done' || record.stage === 'failed') return record;
  if (STAGE_RANK[stage] > STAGE_RANK[record.stage]) return { ...record, stage };
  return record;
}

function fail(record: PerFileProgress, error: string): PerFileProgress {
  if (record.stage === 'done' || record.stage === 'failed') return record;
  return { ...record, stage: 'failed', error };
}

function applyToMany(
  state: ProgressState,
  uploadIds: string[],
  fn: (record: PerFileProgress) => PerFileProgress,
): ProgressState {
  let changed = false;
  const byId = { ...state.byId };
  for (const id of uploadIds) {
    const record = byId[id];
    if (!record) continue;
    const next = fn(record);
    if (next !== record) {
      byId[id] = next;
      changed = true;
    }
  }
  return changed ? { ...state, byId } : state;
}

function replaceOne(
  state: ProgressState,
  uploadId: string,
  next: PerFileProgress,
): ProgressState {
  if (state.byId[uploadId] === next) return state;
  return { ...state, byId: { ...state.byId, [uploadId]: next } };
}

function reducePresigned(
  state: ProgressState,
  event: Extract<ProgressEvent, { type: 'presigned' }>,
): ProgressState {
  const byId = { ...state.byId };
  const added: string[] = [];
  for (const u of event.uploads) {
    if (byId[u.uploadId]) continue;
    byId[u.uploadId] = {
      jobId: event.jobId,
      dataSourceId: event.dataSourceId,
      uploadId: u.uploadId,
      filename: u.filename,
      stage: 'uploading',
    };
    added.push(u.uploadId);
  }
  if (added.length === 0) return state;
  return { byId, order: [...state.order, ...added] };
}

type WireStage = {
  jobId: string;
  dataSourceId: string;
  uploadId: string;
  filename: string;
} & (
  | { stage: Exclude<IngestStage, 'failed'> }
  | { stage: 'failed'; error: string }
);
function recordFromWire(wire: WireStage): PerFileProgress {
  const { jobId, dataSourceId, uploadId, filename } = wire;
  const identity = { jobId, dataSourceId, uploadId, filename };
  return wire.stage === 'failed'
    ? { ...identity, stage: 'failed', error: wire.error }
    : { ...identity, stage: wire.stage };
}

function seed(state: ProgressState, record: PerFileProgress): ProgressState {
  return {
    byId: { ...state.byId, [record.uploadId]: record },
    order: [...state.order, record.uploadId],
  };
}

function mergeWire(state: ProgressState, wire: WireStage): ProgressState {
  const record = state.byId[wire.uploadId];
  if (!record) return state;
  const next =
    wire.stage === 'failed'
      ? fail(record, wire.error)
      : advance(record, wire.stage);
  return replaceOne(state, wire.uploadId, next);
}

function reduceServerStage(
  state: ProgressState,
  event: Extract<ProgressEvent, { type: 'serverStage' }>,
): ProgressState {
  if (!state.byId[event.uploadId]) return seed(state, recordFromWire(event));
  return mergeWire(state, event);
}

function reduceHydrate(
  state: ProgressState,
  event: Extract<ProgressEvent, { type: 'hydrate' }>,
): ProgressState {
  let next = state;
  for (const upload of event.uploads) {
    next = next.byId[upload.uploadId]
      ? mergeWire(next, upload)
      : seed(next, recordFromWire(upload));
  }
  return next;
}

function reduceRetire(
  state: ProgressState,
  event: Extract<ProgressEvent, { type: 'retire' }>,
): ProgressState {
  const jobIds = new Set(event.jobIds);
  const removed = new Set(
    state.order.filter((id) => {
      const record = state.byId[id];
      return record?.stage === 'done' && jobIds.has(record.jobId);
    }),
  );
  if (removed.size === 0) return state;
  const byId = { ...state.byId };
  for (const id of removed) delete byId[id];
  return { byId, order: state.order.filter((id) => !removed.has(id)) };
}

export function ingestProgressReducer(
  state: ProgressState,
  event: ProgressEvent,
): ProgressState {
  switch (event.type) {
    case 'hydrate': {
      return reduceHydrate(state, event);
    }
    case 'presigned': {
      return reducePresigned(state, event);
    }
    case 'retire': {
      return reduceRetire(state, event);
    }
    case 'putFailed': {
      const record = state.byId[event.uploadId];
      if (!record) return state;
      return replaceOne(state, event.uploadId, fail(record, event.error));
    }
    case 'enqueued': {
      return applyToMany(state, event.uploadIds, (r) => advance(r, 'queued'));
    }
    case 'enqueueFailed': {
      return applyToMany(state, event.uploadIds, (r) => fail(r, event.error));
    }
    case 'serverStage': {
      return reduceServerStage(state, event);
    }
  }
}

export function deriveFiles(state: ProgressState): PerFileProgress[] {
  return state.order
    .map((id) => state.byId[id])
    .filter((r): r is PerFileProgress => r !== undefined);
}

export interface ProgressSummary {
  total: number;
  succeeded: number;
  failed: number;
  inProgress: number;
  isComplete: boolean;
}

export function deriveSummary(files: PerFileProgress[]): ProgressSummary {
  const succeeded = files.filter((f) => f.stage === 'done').length;
  const failed = files.filter((f) => f.stage === 'failed').length;
  const total = files.length;
  const inProgress = total - succeeded - failed;
  return {
    total,
    succeeded,
    failed,
    inProgress,
    isComplete: total > 0 && inProgress === 0,
  };
}

const TERMINAL: ReadonlySet<Stage> = new Set(['done', 'failed']);

export function deriveCompletedJobIds(files: PerFileProgress[]): Set<string> {
  const byJob = new Map<string, PerFileProgress[]>();
  for (const f of files) {
    const list = byJob.get(f.jobId) ?? [];
    list.push(f);
    byJob.set(f.jobId, list);
  }
  const completed = new Set<string>();
  for (const [jobId, list] of byJob) {
    if (list.every((f) => TERMINAL.has(f.stage))) completed.add(jobId);
  }
  return completed;
}
