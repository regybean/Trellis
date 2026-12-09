import { MDocument } from '@mastra/rag';
import { embedMany } from 'ai';
import { and, eq, sql } from 'drizzle-orm';
import { v5 as uuidv5 } from 'uuid';

import { createDb } from '@acme/db';
import { logger } from '@acme/logger';
import { embedModel, embedProviderOptions } from '@acme/models';

import type { DocumentMetadata } from './schemas/documents-schema';
import { assertDataSourceOwned } from './data-source';
import { env } from './env';
import { extractText } from './parsing';
import {
  documents,
  metadataField,
  SCOPE_KEYS,
} from './schemas/documents-schema';
import { ensureVectorIndex, indexName, pgVector } from './vector';

const TEXT_NODE_NAMESPACE = '3b241101-e2bb-4255-8caf-4136c566a962';

export interface UploadScope {
  ownerId: string;
  dataSourceId: string;
}

export function deriveChunkId(
  text: string,
  fileName: string,
  { ownerId, dataSourceId }: UploadScope,
) {
  return uuidv5(
    `${ownerId}-${dataSourceId}-${fileName}-${text.trim()}`,
    TEXT_NODE_NAMESPACE,
  );
}

export class DocumentParseError extends Error {
  constructor(readonly fileName: string) {
    super(`No document could be parsed from file: ${fileName}`);
    this.name = 'DocumentParseError';
  }
}

export type StageReporter<TStage extends string> = (
  stage: TStage,
) => void | Promise<void>;

export type RagUploadStage = 'parsing' | 'embedding';

export interface UploadDocOptions {
  onStage?: StageReporter<RagUploadStage>;
}

interface ParsedDocument {
  file: File;
  uploadTimestamp: number;
  chunks: { text: string }[];
  scope: UploadScope;
}

export function dedupeChunks({
  file,
  uploadTimestamp,
  chunks,
  scope,
}: ParsedDocument) {
  const byId = new Map<string, DocumentMetadata>();
  for (const chunk of chunks) {
    const id = deriveChunkId(chunk.text, file.name, scope);
    byId.set(id, {
      text: chunk.text,
      file_name: file.name,
      upload_timestamp: uploadTimestamp,
      chunk_size: env.CHUNK_SIZE,
      parser: 'officeparser',
      [SCOPE_KEYS.owner_id]: scope.ownerId,
      [SCOPE_KEYS.data_source_id]: scope.dataSourceId,
    });
  }
  return { ids: [...byId.keys()], metadata: [...byId.values()] };
}

const vdb = createDb({ database: env.DB_VECTOR_NAME });

export interface DocumentSummary {
  dataSourceId: string;
  filename: string;
  count: number;
  uploadTimestamp: number;
}

/**
 * Parse, chunk, embed and index ONE file into the knowledge base, reporting its
 * `parsing` / `embedding` transitions through the injected reporter. Idempotent by
 * construction: `dedupeChunks` derives each chunk's id from its content + filename
 * + destination scope, so a re-upload into the same Source upserts in place
 * rather than duplicating (no skip-checkpoint). Throws `DocumentParseError` when
 * the file yields no parseable text, `DataSourceOwnershipError` when the
 * destination Source is not the caller's, and any other failure (parse, embed,
 * upsert) propagates raw.
 */
export async function uploadDoc(
  file: File,
  scope: UploadScope,
  { onStage }: UploadDocOptions = {},
) {
  await ensureVectorIndex();

  await onStage?.('parsing');
  const text = await extractText(file);
  if (!text.trim()) throw new DocumentParseError(file.name);

  const uploadTimestamp = Date.now();
  const doc = MDocument.fromText(text, {
    file_name: file.name,
    upload_timestamp: uploadTimestamp,
    chunk_size: env.CHUNK_SIZE,
    parser: 'officeparser',
  });
  const chunks = await doc.chunk({
    strategy: 'sentence',
    maxSize: env.CHUNK_SIZE,
    overlap: env.CHUNK_OVERLAP,
  });

  const { ids, metadata } = dedupeChunks({
    file,
    uploadTimestamp,
    chunks,
    scope,
  });

  if (ids.length === 0) {
    logger.warn(
      { fileName: file.name },
      '[Chunked]: No chunks produced; nothing to index.',
    );
    return;
  }

  await onStage?.('embedding');
  const { embeddings } = await embedMany({
    model: embedModel,
    values: metadata.map((m) => m.text),
    providerOptions: embedProviderOptions('document'),
  });

  await assertDataSourceOwned({
    ownerId: scope.ownerId,
    dataSourceIds: [scope.dataSourceId],
  });

  logger.info(`[Chunked]: Indexing ${ids.length} chunk(s) for ${file.name}.`);

  await pgVector.upsert({ indexName, ids, vectors: embeddings, metadata });
}

/**
 * The owner's Documents, optionally narrowed to one Data Source.
 */
export async function listDocuments({
  ownerId,
  dataSourceId,
}: {
  ownerId: string;
  dataSourceId?: string;
}) {
  const scope = dataSourceId
    ? and(
        eq(metadataField(SCOPE_KEYS.owner_id), ownerId),
        eq(metadataField(SCOPE_KEYS.data_source_id), dataSourceId),
      )
    : eq(metadataField(SCOPE_KEYS.owner_id), ownerId);

  const summaries: DocumentSummary[] = await vdb
    .select({
      dataSourceId: metadataField(SCOPE_KEYS.data_source_id),
      filename: metadataField('file_name'),
      count: sql<number>`count(*)::integer`,
      uploadTimestamp: sql<number>`max((${metadataField('upload_timestamp')})::double precision)`,
    })
    .from(documents)
    .where(scope)
    .groupBy(
      metadataField(SCOPE_KEYS.data_source_id),
      metadataField('file_name'),
    );
  return summaries;
}

/**
 * How many Documents a Source already holds — distinct filenames, not chunks,
 * because the cap counts Documents.
 */
export async function countDocuments({
  ownerId,
  dataSourceId,
}: UploadScope): Promise<number> {
  const [row] = await vdb
    .select({
      count: sql<number>`count(distinct ${metadataField('file_name')})::integer`,
    })
    .from(documents)
    .where(
      and(
        eq(metadataField(SCOPE_KEYS.owner_id), ownerId),
        eq(metadataField(SCOPE_KEYS.data_source_id), dataSourceId),
      ),
    );
  return row?.count ?? 0;
}

/**
 * Delete one Document: every chunk carrying this owner, Source and filename.
 */
export async function deleteDocument({
  ownerId,
  dataSourceId,
  fileName,
}: UploadScope & { fileName: string }) {
  const deleted = await vdb
    .delete(documents)
    .where(
      and(
        eq(metadataField(SCOPE_KEYS.owner_id), ownerId),
        eq(metadataField(SCOPE_KEYS.data_source_id), dataSourceId),
        eq(metadataField('file_name'), fileName),
      ),
    )
    .returning({ id: documents.id });

  logger.info(
    { ownerId, dataSourceId, fileName, deletedCount: deleted.length },
    'Deleted document',
  );
  return { deletedCount: deleted.length, fileName };
}
