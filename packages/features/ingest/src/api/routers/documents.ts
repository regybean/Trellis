import { randomUUID } from 'node:crypto';
import { tracked, TRPCError } from '@trpc/server';

import { logger } from '@acme/logger';
import { env as ragEnv } from '@acme/rag/env';
import { mapDataSourceOwnershipError } from '@acme/rag/ownership-trpc';
import {
  assertDataSourceOwned,
  countDocuments,
  deleteDocument,
  listDataSources,
  listDocuments,
} from '@acme/rag/server';

import { generatePresignedUploadUrl } from '../../utils/s3-client';
import {
  deleteDocumentSchema,
  getPresignedUrlsSchema,
  listDocumentsSchema,
  progressReaderSchema,
  startIngestJobSchema,
} from '../schemas/ingest-schema';
import { readProgressSnapshot } from '../services/ingest-progress-snapshot';
import { tailIngestProgress } from '../services/ingest-progress-stream';
import { enqueueIngestJob } from '../services/ingest-queue';
import { createTRPCRouter, protectedProcedure } from '../trpc';

async function assertOwned(ownerId: string, dataSourceId: string) {
  try {
    await assertDataSourceOwned({ ownerId, dataSourceIds: [dataSourceId] });
  } catch (error) {
    mapDataSourceOwnershipError(error);
  }
}

function capMessage(cap: number, headroom: number) {
  if (headroom === 0) return `This data source is full (${cap} documents).`;
  const plural = headroom === 1 ? '' : 's';
  return `This data source has room for ${headroom} more document${plural}.`;
}

export const documentsRouter = createTRPCRouter({
  list: protectedProcedure
    .input(listDocumentsSchema)
    .query(async ({ ctx, input }) => {
      const ownerId = ctx.session.user.id;
      if (input.dataSourceId) await assertOwned(ownerId, input.dataSourceId);

      const [documents, sources] = await Promise.all([
        listDocuments({ ownerId, dataSourceId: input.dataSourceId }),
        listDataSources({ ownerId }),
      ]);

      const nameById = new Map(sources.map((s) => [s.id, s.name]));
      return documents.flatMap((doc) => {
        const dataSourceName = nameById.get(doc.dataSourceId);
        return dataSourceName ? [{ ...doc, dataSourceName }] : [];
      });
    }),

  getPresignedUploadUrls: protectedProcedure
    .input(getPresignedUrlsSchema)
    .mutation(async ({ ctx, input }) => {
      const { id: userId } = ctx.session.user;
      const { dataSourceId } = input;
      await assertOwned(userId, dataSourceId);

      const cap = ragEnv.MAX_DOCUMENTS_PER_DATA_SOURCE;
      const existing = await countDocuments({ ownerId: userId, dataSourceId });
      if (existing + input.files.length > cap) {
        throw new TRPCError({
          code: 'TOO_MANY_REQUESTS',
          message: capMessage(cap, Math.max(cap - existing, 0)),
        });
      }

      // Annotated `string` so the branded UUID template type doesn't leak into
      // the wire contract — clients receive plain strings.
      const jobId: string = randomUUID();
      const uploads = await Promise.all(
        input.files.map(async (file) => {
          const uploadId: string = randomUUID();
          const s3Key = `uploads/${jobId}/${uploadId}/${file.filename}`;
          const uploadUrl = await generatePresignedUploadUrl(
            s3Key,
            file.contentType,
          );
          return { uploadId, filename: file.filename, s3Key, uploadUrl };
        }),
      );

      logger.info(
        { userId, jobId, dataSourceId, fileCount: input.files.length },
        'Generated presigned upload URLs',
      );

      return { jobId, uploads };
    }),

  startIngestJob: protectedProcedure
    .input(startIngestJobSchema)
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const { jobId, dataSourceId, uploads } = input;
      await assertOwned(userId, dataSourceId);

      const prefix = `uploads/${jobId}/`;
      const stray = uploads.find((u) => !u.s3Key.startsWith(prefix));
      if (stray) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: `s3Key does not belong to job ${jobId}: ${stray.s3Key}`,
        });
      }

      try {
        await enqueueIngestJob({ jobId, userId, dataSourceId, uploads });
      } catch (error) {
        logger.error(
          { err: error, userId, jobId },
          'Failed to enqueue ingest job',
        );
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to start ingest job',
          cause: error,
        });
      }

      logger.info(
        { userId, jobId, dataSourceId, fileCount: uploads.length },
        'Ingest job enqueued',
      );
      return { jobId };
    }),

  progressSnapshot: protectedProcedure.query(async ({ ctx }) => {
    const userId = ctx.session.user.id;
    return readProgressSnapshot(userId);
  }),

  progress: protectedProcedure
    .input(progressReaderSchema)
    .subscription(async function* ({ ctx, input, signal }) {
      const userId = ctx.session.user.id;

      logger.info(
        { userId, lastEventId: input.lastEventId, sinceId: input.sinceId },
        'documents.progress: reader attached',
      );

      for await (const { id, event } of tailIngestProgress(
        userId,
        { lastEventId: input.lastEventId, sinceId: input.sinceId },
        signal,
      )) {
        yield tracked(id, event);
      }
    }),

  delete: protectedProcedure
    .input(deleteDocumentSchema)
    .mutation(async ({ ctx, input }) => {
      const ownerId = ctx.session.user.id;
      await assertOwned(ownerId, input.dataSourceId);

      return deleteDocument({
        ownerId,
        dataSourceId: input.dataSourceId,
        fileName: input.filename,
      });
    }),
});
