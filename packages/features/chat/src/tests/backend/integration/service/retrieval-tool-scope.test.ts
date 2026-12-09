import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  createDataSource,
  deleteDataSource,
  resolveRetrievalScope,
  uploadDoc,
} from '@acme/rag/server';

import { chatAgent } from '../../../../api/services/chat-agent';

type TrustedContext = Awaited<
  ReturnType<typeof resolveRetrievalScope>
>['requestContext'];

interface ExecutableRetrievalTool {
  execute: (
    input: { queryText: string; topK: number },
    context: { requestContext: TrustedContext },
  ) => Promise<unknown>;
}

function isExecutable(tool: unknown): tool is ExecutableRetrievalTool {
  return (
    typeof tool === 'object' &&
    tool !== null &&
    'execute' in tool &&
    typeof tool.execute === 'function'
  );
}

const MODEL_AUTHORED_TOPK = 1;

const toolOutputSchema = z.object({
  sources: z.array(
    z.object({ metadata: z.object({ file_name: z.string() }).loose() }),
  ),
});

function txtFile(name: string) {
  return new File([`Content of ${name} worth chunking.`], name, {
    type: 'text/plain',
  });
}

const sorted = (fileNames: string[]) =>
  fileNames.toSorted((a, b) => a.localeCompare(b));

async function retrieveThroughTool(ownerId: string, dataSourceIds: string[]) {
  const { requestContext } = await resolveRetrievalScope({
    ownerId,
    dataSourceIds,
  });

  const tools: Record<string, unknown> = await chatAgent.listTools();
  const vectorQuery = tools.vectorQuery;
  if (!isExecutable(vectorQuery)) {
    throw new Error('chatAgent has no executable vectorQuery tool');
  }

  const { sources } = toolOutputSchema.parse(
    await vectorQuery.execute(
      { queryText: 'anything at all', topK: MODEL_AUTHORED_TOPK },
      { requestContext },
    ),
  );

  return sorted(sources.map((source) => source.metadata.file_name));
}

describe('retrieval tool scope (integration)', () => {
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
    const a1Source = await createDataSource({
      ownerId: ownerA,
      id: crypto.randomUUID(),
      name: `A1 ${run}`,
    });
    const a2Source = await createDataSource({
      ownerId: ownerA,
      id: crypto.randomUUID(),
      name: `A2 ${run}`,
    });
    const b1Source = await createDataSource({
      ownerId: ownerB,
      id: crypto.randomUUID(),
      name: `B1 ${run}`,
    });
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
    await deleteDataSource({ ownerId: ownerA, id: a1 });
    await deleteDataSource({ ownerId: ownerA, id: a2 });
    await deleteDataSource({ ownerId: ownerB, id: b1 });
  });

  it("returns exactly the selected Source's chunks through the tool", async () => {
    await expect(retrieveThroughTool(ownerA, [a1])).resolves.toEqual(
      sorted([names.a1First, names.a1Second]),
    );
  });

  it('returns exactly the union when two Sources are selected', async () => {
    await expect(retrieveThroughTool(ownerA, [a1, a2])).resolves.toEqual(
      sorted([names.a1First, names.a1Second, names.a2Only]),
    );
  });

  it("never reaches another user's chunks through the tool", async () => {
    const retrieved = await retrieveThroughTool(ownerA, [a1, a2]);

    expect(retrieved).not.toContain(names.b1Only);
  });

  it("scopes B to B's own Source, over the same corpus", async () => {
    await expect(retrieveThroughTool(ownerB, [b1])).resolves.toEqual([
      names.b1Only,
    ]);
  });

  it('returns nothing at all for an empty scope', async () => {
    // `{ $in: [] }` reaches Postgres through the tool and matches nothing.
    // Retrieve-nothing is the ordinary empty set, not a missing filter — which
    // matters because the tool treats an empty-OBJECT filter as "enable
    // filtering, then drop the empty filter" and runs unfiltered on the fast
    // path. An empty `$in` must not collapse into that.
    await expect(retrieveThroughTool(ownerA, [])).resolves.toEqual([]);
  });
});
