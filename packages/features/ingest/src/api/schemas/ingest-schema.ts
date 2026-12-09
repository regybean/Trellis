import { z } from 'zod/v4';

export const getPresignedUrlsSchema = z.object({
  dataSourceId: z.uuid(),
  files: z
    .array(
      z.object({
        filename: z.string().min(1, 'Filename is required'),
        contentType: z.string().min(1, 'Content type is required'),
      }),
    )
    .min(1, 'At least one file is required'),
});
export type GetPresignedUrlsInput = z.infer<typeof getPresignedUrlsSchema>;

export const startIngestJobSchema = z.object({
  jobId: z.string().min(1),
  dataSourceId: z.uuid(),
  uploads: z
    .array(
      z.object({
        uploadId: z.string().min(1),
        filename: z.string().min(1),
        s3Key: z.string().min(1),
      }),
    )
    .min(1, 'At least one upload is required'),
});
export type StartIngestJobInput = z.infer<typeof startIngestJobSchema>;

export const progressReaderSchema = z.object({
  lastEventId: z.string().nullish(),
  sinceId: z.string().nullish(),
});
export type ProgressReaderInput = z.infer<typeof progressReaderSchema>;

export const listDocumentsSchema = z.object({
  dataSourceId: z.uuid().optional(),
});
export type ListDocumentsInput = z.infer<typeof listDocumentsSchema>;

export const deleteDocumentSchema = z.object({
  dataSourceId: z.uuid(),
  filename: z.string().min(1),
});
export type DeleteDocumentInput = z.infer<typeof deleteDocumentSchema>;
