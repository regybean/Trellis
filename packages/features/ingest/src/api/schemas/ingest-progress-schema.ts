import { z } from 'zod/v4';

const base = {
  jobId: z.string().min(1),
  dataSourceId: z.uuid(),
  uploadId: z.string().min(1),
  filename: z.string().min(1),
};

export const ingestProgressEventSchema = z.discriminatedUnion('stage', [
  z.object({ ...base, stage: z.literal('queued') }),
  z.object({ ...base, stage: z.literal('parsing') }),
  z.object({ ...base, stage: z.literal('embedding') }),
  z.object({ ...base, stage: z.literal('done') }),
  z.object({ ...base, stage: z.literal('failed'), error: z.string() }),
]);

export type IngestProgressEvent = z.infer<typeof ingestProgressEventSchema>;

export type IngestStage = IngestProgressEvent['stage'];
