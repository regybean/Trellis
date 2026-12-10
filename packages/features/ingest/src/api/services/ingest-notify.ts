import { publish } from '@acme/notifications/server';

export const INGEST_JOB_COMPLETE_KIND = 'ingest.job-complete';

export interface JobFailure {
  uploadId: string;
  filename: string;
  error: string;
}

export interface JobCompleteSummary {
  jobId: string;
  total: number;
  succeeded: number;
  failed: JobFailure[];
}

export function notifyJobComplete(userId: string, summary: JobCompleteSummary) {
  const failedCount = summary.failed.length;
  const docWord = summary.succeeded === 1 ? 'document' : 'documents';
  const message =
    failedCount === 0
      ? `${summary.succeeded} ${docWord} indexed`
      : `${summary.succeeded} of ${summary.total} documents indexed, ${failedCount} failed`;

  return publish(userId, {
    kind: INGEST_JOB_COMPLETE_KIND,
    level: failedCount === 0 ? 'success' : 'error',
    message,
    data: { ...summary },
  });
}
