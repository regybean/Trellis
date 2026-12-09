import { asc, eq } from 'drizzle-orm';

import { createDb } from '@acme/db';

import { env } from '../../../env';
import {
  documents,
  metadataField,
  SCOPE_KEYS,
} from '../../../schemas/documents-schema';

const vdb = createDb({ database: env.DB_VECTOR_NAME });

export interface StoredChunk {
  vectorId: string;
  fileName: string;
  dataSourceId: string;
}

export function chunksOwnedBy(ownerId: string): Promise<StoredChunk[]> {
  return vdb
    .select({
      vectorId: documents.vectorId,
      fileName: metadataField('file_name'),
      dataSourceId: metadataField(SCOPE_KEYS.data_source_id),
    })
    .from(documents)
    .where(eq(metadataField(SCOPE_KEYS.owner_id), ownerId))
    .orderBy(asc(documents.id));
}

export function chunksIn(dataSourceId: string): Promise<StoredChunk[]> {
  return vdb
    .select({
      vectorId: documents.vectorId,
      fileName: metadataField('file_name'),
      dataSourceId: metadataField(SCOPE_KEYS.data_source_id),
    })
    .from(documents)
    .where(eq(metadataField(SCOPE_KEYS.data_source_id), dataSourceId))
    .orderBy(asc(documents.id));
}
