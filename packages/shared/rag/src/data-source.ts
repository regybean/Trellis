import { RequestContext } from '@mastra/core/request-context';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';

import { createDb, isUniqueViolation } from '@acme/db';
import { logger } from '@acme/logger';

import { env } from './env';
import {
  dataSource,
  DataSourceName,
  selectDataSourceSchema,
} from './schemas/data-source-schema';
import {
  documents,
  metadataField,
  SCOPE_KEYS,
} from './schemas/documents-schema';
import { ensureVectorIndex } from './vector';

const db = createDb();

const vdb = createDb({ database: env.DB_VECTOR_NAME });

/**
 * The caller asked for a Data Source that is not theirs — or no longer exists.
 */
export class DataSourceOwnershipError extends Error {
  readonly dataSourceIds: string[];
  constructor(dataSourceIds: string[]) {
    super(
      `Data source(s) ${dataSourceIds.join(', ')} are not owned by this user`,
    );
    this.name = 'DataSourceOwnershipError';
    this.dataSourceIds = dataSourceIds;
  }
}

/**
 * The owner already has a Data Source under this name, case-insensitively.
 */
export class DataSourceNameConflictError extends Error {
  readonly dataSourceName: string;
  constructor(name: string) {
    super(`A data source named ${name} already exists`);
    this.name = 'DataSourceNameConflictError';
    this.dataSourceName = name;
  }
}

/** The owner is at `MAX_DATA_SOURCES_PER_USER` and cannot create another. */
export class DataSourceQuotaError extends Error {
  readonly cap: number;
  constructor(cap: number) {
    super(`Data source limit of ${cap} reached`);
    this.name = 'DataSourceQuotaError';
    this.cap = cap;
  }
}

export const retrievalContextSchema = z.object({
  filter: z.object({
    [SCOPE_KEYS.owner_id]: z.string().min(1),
    [SCOPE_KEYS.data_source_id]: z.object({ $in: z.array(z.uuid()) }),
  }),
  topK: z.number().int().positive(),
});

type RetrievalContextValues = z.infer<typeof retrievalContextSchema>;

export interface DataSourceScope {
  ownerId: string;
  dataSourceIds: string[];
}

function buildDataSourceFilter({
  ownerId,
  dataSourceIds,
}: DataSourceScope): RetrievalContextValues['filter'] {
  return {
    [SCOPE_KEYS.owner_id]: ownerId,
    [SCOPE_KEYS.data_source_id]: { $in: dataSourceIds },
  };
}

/**
 * The ownership rule, in its narrowing form: the subset of a raw selection the
 * caller actually owns, as whole rows, deduped and in request order. An empty
 * request costs no query.
 */
export async function ownedDataSources({
  ownerId,
  dataSourceIds,
}: DataSourceScope) {
  const requested = [...new Set(dataSourceIds)];
  if (requested.length === 0) return [];

  const rows = await db
    .select()
    .from(dataSource)
    .where(
      and(eq(dataSource.ownerId, ownerId), inArray(dataSource.id, requested)),
    );

  const byId = new Map(rows.map((row) => [row.id, row]));
  return requested
    .map((id) => byId.get(id))
    .filter((row) => row !== undefined)
    .map((row) => selectDataSourceSchema.parse(row));
}

export async function ownedDataSourceIds(scope: DataSourceScope) {
  const owned = await ownedDataSources(scope);
  return owned.map((source) => source.id);
}

/**
 * The ownership rule, in its rejecting form: throws `DataSourceOwnershipError`
 * naming the ids that are not the caller's. An empty request is trivially owned.
 */
export async function assertDataSourceOwned({
  ownerId,
  dataSourceIds,
}: DataSourceScope) {
  const requested = [...new Set(dataSourceIds)];
  const owned = await ownedDataSourceIds({ ownerId, dataSourceIds: requested });
  if (owned.length === requested.length) return;

  const ownedIds = new Set(owned);
  throw new DataSourceOwnershipError(
    requested.filter((id) => !ownedIds.has(id)),
  );
}

/**
 * Resolve a caller's Source selection into a trusted retrieval context.
 */
export async function resolveRetrievalScope({
  ownerId,
  dataSourceIds,
}: DataSourceScope) {
  const scoped = await ownedDataSourceIds({ ownerId, dataSourceIds });

  const requestContext = new RequestContext<RetrievalContextValues>([
    ['filter', buildDataSourceFilter({ ownerId, dataSourceIds: scoped })],
    ['topK', env.RETRIEVAL_TOP_K],
  ]);

  return { requestContext, hasSources: scoped.length > 0 };
}

/** A caller's own Data Sources, oldest first. */
export async function listDataSources({ ownerId }: { ownerId: string }) {
  const rows = await db
    .select()
    .from(dataSource)
    .where(eq(dataSource.ownerId, ownerId))
    .orderBy(asc(dataSource.createdAt));

  return rows.map((row) => selectDataSourceSchema.parse(row));
}

export async function createDataSource({
  ownerId,
  id,
  name,
}: {
  ownerId: string;
  id: string;
  name: string;
}) {
  const [existing] = await db
    .select({ count: sql<number>`count(*)::integer` })
    .from(dataSource)
    .where(eq(dataSource.ownerId, ownerId));

  if ((existing?.count ?? 0) >= env.MAX_DATA_SOURCES_PER_USER) {
    throw new DataSourceQuotaError(env.MAX_DATA_SOURCES_PER_USER);
  }

  const parsedName = DataSourceName.parse(name);

  const [created] = await db
    .insert(dataSource)
    .values({ id, ownerId, name: parsedName })
    .returning()
    .catch((error: unknown) => {
      if (isUniqueViolation(error, 'data_source_owner_name_unique')) {
        throw new DataSourceNameConflictError(parsedName);
      }
      throw error;
    });

  if (!created) {
    throw new Error(`Failed to create data source ${id}`);
  }

  logger.info({ ownerId, dataSourceId: created.id }, 'data source created');
  return selectDataSourceSchema.parse(created);
}

export async function renameDataSource({
  ownerId,
  id,
  name,
}: {
  ownerId: string;
  id: string;
  name: string;
}) {
  const [updated] = await db
    .update(dataSource)
    .set({ name: DataSourceName.parse(name), updatedAt: new Date() })
    .where(and(eq(dataSource.id, id), eq(dataSource.ownerId, ownerId)))
    .returning();

  if (!updated) throw new DataSourceOwnershipError([id]);

  logger.info({ ownerId, dataSourceId: id }, 'data source renamed');
  return selectDataSourceSchema.parse(updated);
}

export async function deleteDataSource({
  ownerId,
  id,
}: {
  ownerId: string;
  id: string;
}) {
  await assertDataSourceOwned({ ownerId, dataSourceIds: [id] });

  await ensureVectorIndex();

  const deletedChunks = await vdb
    .delete(documents)
    .where(
      and(
        eq(metadataField(SCOPE_KEYS.owner_id), ownerId),
        eq(metadataField(SCOPE_KEYS.data_source_id), id),
      ),
    )
    .returning({ id: documents.id });

  await db
    .delete(dataSource)
    .where(and(eq(dataSource.id, id), eq(dataSource.ownerId, ownerId)));

  logger.info(
    { ownerId, dataSourceId: id, deletedChunkCount: deletedChunks.length },
    'data source deleted',
  );
  return { id, deletedChunkCount: deletedChunks.length };
}
