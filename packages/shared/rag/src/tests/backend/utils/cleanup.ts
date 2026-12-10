import { eq, inArray } from 'drizzle-orm';

import { createDb } from '@acme/db';

import { env } from '../../../env';
import { dataSource } from '../../../schemas/data-source-schema';
import {
  documents,
  metadataField,
  SCOPE_KEYS,
} from '../../../schemas/documents-schema';
import { ensureVectorIndex } from '../../../vector';

const db = createDb();
const vdb = createDb({ database: env.DB_VECTOR_NAME });

export async function cleanupDataSources(ownerIds: string[]) {
  if (ownerIds.length === 0) return;

  await ensureVectorIndex();

  await vdb
    .delete(documents)
    .where(inArray(metadataField(SCOPE_KEYS.owner_id), ownerIds));

  for (const ownerId of ownerIds) {
    await db.delete(dataSource).where(eq(dataSource.ownerId, ownerId));
  }
}
