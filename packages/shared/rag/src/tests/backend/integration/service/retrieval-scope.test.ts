import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  createDataSource,
  deleteDataSource,
  resolveRetrievalScope,
} from '../../../../data-source';
import { uploadDoc } from '../../../../document-uploader';
import { EMBED_DIMENSIONS } from '../../../../schemas/documents-schema';
import { indexName, pgVector } from '../../../../vector';
import { cleanupDataSources } from '../../utils/cleanup';

const queryVector = Array.from({ length: EMBED_DIMENSIONS }, () => 0.1);

function txtFile(name: string) {
  return new File([`Content of ${name} worth chunking.`], name, {
    type: 'text/plain',
  });
}

function newSource(ownerId: string, name: string) {
  return createDataSource({ ownerId, id: crypto.randomUUID(), name });
}

async function retrieve(ownerId: string, dataSourceIds: string[]) {
  const { requestContext } = await resolveRetrievalScope({
    ownerId,
    dataSourceIds,
  });

  const results = await pgVector.query({
    indexName,
    queryVector,
    topK: requestContext.get('topK'),
    filter: requestContext.get('filter'),
  });

  return results
    .map((result) => String(result.metadata?.file_name))
    .toSorted((a, b) => a.localeCompare(b));
}

const sorted = (fileNames: string[]) =>
  fileNames.toSorted((a, b) => a.localeCompare(b));

describe('retrieval scope (integration)', () => {
  const owners: string[] = [];

  const run = crypto.randomUUID().slice(0, 8);
  const ownerA = `user_a_${run}`;
  const ownerB = `user_b_${run}`;
  const names = {
    a1First: `a1-first-${run}.txt`,
    a1Second: `a1-second-${run}.txt`,
    a2Only: `a2-only-${run}.txt`,
    b1Only: `b1-only-${run}.txt`,
  };

  let a1 = '';
  let a2 = '';
  let b1 = '';

  beforeAll(async () => {
    owners.push(ownerA, ownerB);

    const a1Source = await newSource(ownerA, `A1 ${run}`);
    const a2Source = await newSource(ownerA, `A2 ${run}`);
    const b1Source = await newSource(ownerB, `B1 ${run}`);
    a1 = a1Source.id;
    a2 = a2Source.id;
    b1 = b1Source.id;

    await uploadDoc(txtFile(names.a1First), {
      ownerId: ownerA,
      dataSourceId: a1,
    });
    await uploadDoc(txtFile(names.a1Second), {
      ownerId: ownerA,
      dataSourceId: a1,
    });
    await uploadDoc(txtFile(names.a2Only), {
      ownerId: ownerA,
      dataSourceId: a2,
    });
    await uploadDoc(txtFile(names.b1Only), {
      ownerId: ownerB,
      dataSourceId: b1,
    });
  });

  afterAll(async () => {
    await cleanupDataSources(owners.splice(0));
  });

  it('returns exactly the chunks of the one selected Source', async () => {
    await expect(retrieve(ownerA, [a1])).resolves.toEqual(
      sorted([names.a1First, names.a1Second]),
    );
  });

  it('returns exactly the union when two Sources are selected', async () => {
    await expect(retrieve(ownerA, [a1, a2])).resolves.toEqual(
      sorted([names.a1First, names.a1Second, names.a2Only]),
    );
  });

  it("never reaches another user's chunks, even for the whole of A's selection", async () => {
    const retrieved = await retrieve(ownerA, [a1, a2]);

    expect(retrieved).not.toContain(names.b1Only);
  });

  it("scopes B to B's own Source, over the same corpus", async () => {
    await expect(retrieve(ownerB, [b1])).resolves.toEqual([names.b1Only]);
  });

  it('returns nothing at all for an empty scope', async () => {
    // `{ $in: [] }` is built unbranched and reaches Postgres here. Retrieve
    // nothing is the ordinary empty set, not a missing filter — which matters
    // because Mastra treats an empty-OBJECT filter as "enable filtering, then
    // drop the empty filter" and runs unfiltered.
    await expect(retrieve(ownerA, [])).resolves.toEqual([]);
  });

  it("drops B's Source id presented by A, rather than failing the call", async () => {
    await expect(retrieve(ownerA, [b1])).resolves.toEqual([]);
    await expect(retrieve(ownerA, [a1, b1])).resolves.toEqual(
      sorted([names.a1First, names.a1Second]),
    );
  });

  it('drops a Source deleted between the selection and the retrieval', async () => {
    const doomed = await newSource(ownerA, `Doomed ${run}`);
    await uploadDoc(txtFile(`doomed-${run}.txt`), {
      ownerId: ownerA,
      dataSourceId: doomed.id,
    });
    await deleteDataSource({ ownerId: ownerA, id: doomed.id });

    await expect(retrieve(ownerA, [a1, doomed.id])).resolves.toEqual(
      sorted([names.a1First, names.a1Second]),
    );
  });

  it('reports an all-dropped selection as having no sources', async () => {
    const { hasSources } = await resolveRetrievalScope({
      ownerId: ownerA,
      dataSourceIds: [b1],
    });

    expect(hasSources).toBe(false);
  });
});
