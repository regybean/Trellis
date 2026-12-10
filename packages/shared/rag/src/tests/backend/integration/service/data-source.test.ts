import { afterEach, describe, expect, it } from 'vitest';

import {
  assertDataSourceOwned,
  createDataSource,
  DataSourceNameConflictError,
  DataSourceOwnershipError,
  DataSourceQuotaError,
  deleteDataSource,
  listDataSources,
  renameDataSource,
  resolveRetrievalScope,
} from '../../../../data-source';
import { deleteDocument, uploadDoc } from '../../../../document-uploader';
import { env } from '../../../../env';
import { chunksIn } from '../../utils/chunks';
import { cleanupDataSources } from '../../utils/cleanup';

function source(ownerId: string, name: string) {
  return createDataSource({ ownerId, id: crypto.randomUUID(), name });
}

async function upload(ownerId: string, dataSourceId: string) {
  const fileName = `cascade-${crypto.randomUUID()}.txt`;
  const file = new File([`Content of ${fileName} worth chunking.`], fileName, {
    type: 'text/plain',
  });
  await uploadDoc(file, { ownerId, dataSourceId });
  return fileName;
}

describe('data source module (integration)', () => {
  const owners: string[] = [];

  function newOwner() {
    const ownerId = `user_${crypto.randomUUID()}`;
    owners.push(ownerId);
    return ownerId;
  }

  afterEach(async () => {
    await cleanupDataSources(owners.splice(0));
  });

  describe('name rules', () => {
    it('rejects a second Source whose name differs only in case', async () => {
      const ownerId = newOwner();
      await source(ownerId, 'Work Notes');

      await expect(source(ownerId, 'work notes')).rejects.toThrow(
        DataSourceNameConflictError,
      );
    });

    it('rejects a second Source whose name differs only in surrounding whitespace', async () => {
      const ownerId = newOwner();
      await source(ownerId, 'Work Notes');

      await expect(source(ownerId, '  Work Notes  ')).rejects.toThrow(
        DataSourceNameConflictError,
      );
    });

    it('names the collision with the name as it was trimmed', async () => {
      const ownerId = newOwner();
      await source(ownerId, 'Work Notes');

      await expect(source(ownerId, '  work notes  ')).rejects.toMatchObject({
        dataSourceName: 'work notes',
      });
    });

    it('stores the case the user typed', async () => {
      const ownerId = newOwner();
      const created = await source(ownerId, 'Work Notes');

      expect(created.name).toBe('Work Notes');
    });

    it('trims the stored name, so trimming cannot be skipped by a caller', async () => {
      const ownerId = newOwner();
      const created = await source(ownerId, '  Work Notes  ');

      expect(created.name).toBe('Work Notes');
    });

    it('lets two different owners hold the same name', async () => {
      const ownerA = newOwner();
      const ownerB = newOwner();

      await source(ownerA, 'Work Notes');
      await expect(source(ownerB, 'Work Notes')).resolves.toMatchObject({
        name: 'Work Notes',
      });
    });

    it('frees the name for reuse after a hard delete', async () => {
      const ownerId = newOwner();
      const first = await source(ownerId, 'Work Notes');

      await deleteDataSource({ ownerId, id: first.id });

      await expect(source(ownerId, 'Work Notes')).resolves.toMatchObject({
        name: 'Work Notes',
      });
    });
  });

  describe('the per-owner cap', () => {
    it('throws at MAX_DATA_SOURCES_PER_USER, with no router having checked', async () => {
      const ownerId = newOwner();
      for (let i = 0; i < env.MAX_DATA_SOURCES_PER_USER; i++) {
        await source(ownerId, `Source ${i}`);
      }

      await expect(source(ownerId, 'One too many')).rejects.toBeInstanceOf(
        DataSourceQuotaError,
      );
    });

    it('counts per owner, so one owner at the cap does not block another', async () => {
      const ownerA = newOwner();
      const ownerB = newOwner();
      for (let i = 0; i < env.MAX_DATA_SOURCES_PER_USER; i++) {
        await source(ownerA, `Source ${i}`);
      }

      await expect(source(ownerB, 'First')).resolves.toMatchObject({
        name: 'First',
      });
    });
  });

  describe('ownership', () => {
    it('drops a Source the caller does not own, rather than rejecting', async () => {
      const ownerA = newOwner();
      const ownerB = newOwner();
      const bSource = await source(ownerB, "B's notes");

      const { requestContext, hasSources } = await resolveRetrievalScope({
        ownerId: ownerA,
        dataSourceIds: [bSource.id],
      });

      expect(hasSources).toBe(false);
      expect(requestContext.get('filter')).toEqual({
        owner_id: ownerA,
        data_source_id: { $in: [] },
      });
    });

    it('keeps the owned half of a mixed selection and drops the rest', async () => {
      const ownerA = newOwner();
      const ownerB = newOwner();
      const aSource = await source(ownerA, "A's notes");
      const bSource = await source(ownerB, "B's notes");

      const { requestContext, hasSources } = await resolveRetrievalScope({
        ownerId: ownerA,
        dataSourceIds: [aSource.id, bSource.id],
      });

      expect(hasSources).toBe(true);
      expect(requestContext.get('filter')).toEqual({
        owner_id: ownerA,
        data_source_id: { $in: [aSource.id] },
      });
    });

    it("names only the ids that were not the caller's", async () => {
      const ownerA = newOwner();
      const ownerB = newOwner();
      const aSource = await source(ownerA, "A's notes");
      const bSource = await source(ownerB, "B's notes");

      let caught: unknown;
      await assertDataSourceOwned({
        ownerId: ownerA,
        dataSourceIds: [aSource.id, bSource.id],
      }).catch((error: unknown) => {
        caught = error;
      });

      expect(caught).toBeInstanceOf(DataSourceOwnershipError);
      if (caught instanceof DataSourceOwnershipError) {
        expect(caught.dataSourceIds).toEqual([bSource.id]);
      }
    });

    it('drops a Source deleted since the selection was made', async () => {
      const ownerId = newOwner();
      const kept = await source(ownerId, 'Staying');
      const deleted = await source(ownerId, 'Going away');
      await deleteDataSource({ ownerId, id: deleted.id });

      const { requestContext, hasSources } = await resolveRetrievalScope({
        ownerId,
        dataSourceIds: [kept.id, deleted.id],
      });

      expect(hasSources).toBe(true);
      expect(requestContext.get('filter')).toEqual({
        owner_id: ownerId,
        data_source_id: { $in: [kept.id] },
      });
    });

    it('still rejects a deleted Source through the rejecting form', async () => {
      const ownerId = newOwner();
      const deleted = await source(ownerId, 'Going away');
      await deleteDataSource({ ownerId, id: deleted.id });

      await expect(
        assertDataSourceOwned({ ownerId, dataSourceIds: [deleted.id] }),
      ).rejects.toBeInstanceOf(DataSourceOwnershipError);
    });

    it('drops an unknown id', async () => {
      const ownerId = newOwner();

      const { hasSources } = await resolveRetrievalScope({
        ownerId,
        dataSourceIds: [crypto.randomUUID()],
      });

      expect(hasSources).toBe(false);
    });
  });

  describe('the resolved retrieval scope', () => {
    it('reports hasSources false and an empty $in for an empty selection', async () => {
      const ownerId = newOwner();

      const { requestContext, hasSources } = await resolveRetrievalScope({
        ownerId,
        dataSourceIds: [],
      });

      expect(hasSources).toBe(false);
      expect(requestContext.get('filter')).toEqual({
        owner_id: ownerId,
        data_source_id: { $in: [] },
      });
    });

    it('carries the verified owner and the selected ids, plus the server-pinned topK', async () => {
      const ownerId = newOwner();
      const first = await source(ownerId, 'First');
      const second = await source(ownerId, 'Second');

      const { requestContext, hasSources } = await resolveRetrievalScope({
        ownerId,
        dataSourceIds: [first.id, second.id],
      });

      expect(hasSources).toBe(true);
      expect(requestContext.get('filter')).toEqual({
        owner_id: ownerId,
        data_source_id: { $in: [first.id, second.id] },
      });
      expect(requestContext.get('topK')).toBe(env.RETRIEVAL_TOP_K);
    });
  });

  describe('list, rename and delete', () => {
    it("lists only the caller's own Sources", async () => {
      const ownerA = newOwner();
      const ownerB = newOwner();
      const aSource = await source(ownerA, "A's notes");
      await source(ownerB, "B's notes");

      const listed = await listDataSources({ ownerId: ownerA });

      expect(listed.map((row) => row.id)).toEqual([aSource.id]);
    });

    it('renames a Source the caller owns', async () => {
      const ownerId = newOwner();
      const created = await source(ownerId, 'Before');

      const renamed = await renameDataSource({
        ownerId,
        id: created.id,
        name: 'After',
      });

      expect(renamed.name).toBe('After');
      expect(renamed.id).toBe(created.id);
    });

    it("refuses to rename another owner's Source", async () => {
      const ownerA = newOwner();
      const ownerB = newOwner();
      const bSource = await source(ownerB, 'Theirs');

      await expect(
        renameDataSource({ ownerId: ownerA, id: bSource.id, name: 'Mine now' }),
      ).rejects.toBeInstanceOf(DataSourceOwnershipError);

      const stillTheirs = await listDataSources({ ownerId: ownerB });
      expect(stillTheirs.map((row) => row.name)).toEqual(['Theirs']);
    });

    it("refuses to delete another owner's Source", async () => {
      const ownerA = newOwner();
      const ownerB = newOwner();
      const bSource = await source(ownerB, 'Theirs');

      await expect(
        deleteDataSource({ ownerId: ownerA, id: bSource.id }),
      ).rejects.toBeInstanceOf(DataSourceOwnershipError);

      const stillTheirs = await listDataSources({ ownerId: ownerB });
      expect(stillTheirs.map((row) => row.id)).toEqual([bSource.id]);
    });

    it('removes the row and leaves siblings alone', async () => {
      const ownerId = newOwner();
      const doomed = await source(ownerId, 'Doomed');
      const keeper = await source(ownerId, 'Keeper');

      await deleteDataSource({ ownerId, id: doomed.id });

      const remaining = await listDataSources({ ownerId });
      expect(remaining.map((row) => row.id)).toEqual([keeper.id]);
    });

    it('deletes cleanly when the Source never held a chunk', async () => {
      const ownerId = newOwner();
      const created = await source(ownerId, 'No chunks');

      await expect(
        deleteDataSource({ ownerId, id: created.id }),
      ).resolves.toMatchObject({ id: created.id, deletedChunkCount: 0 });
    });
  });

  describe('the cascade', () => {
    it("deletes the Source's chunks and leaves every sibling's alone", async () => {
      const ownerA = newOwner();
      const ownerB = newOwner();
      const a1 = await source(ownerA, 'A1');
      const a2 = await source(ownerA, 'A2');
      const b1 = await source(ownerB, 'B1');

      await upload(ownerA, a1.id);
      await upload(ownerA, a1.id);
      await upload(ownerA, a2.id);
      await upload(ownerB, b1.id);

      const a2Before = await chunksIn(a2.id);
      const b1Before = await chunksIn(b1.id);
      expect(await chunksIn(a1.id)).toHaveLength(2);
      expect(a2Before).toHaveLength(1);
      expect(b1Before).toHaveLength(1);

      const result = await deleteDataSource({ ownerId: ownerA, id: a1.id });

      expect(result.deletedChunkCount).toBe(2);
      expect(await chunksIn(a1.id)).toEqual([]);
      expect(await chunksIn(a2.id)).toEqual(a2Before);
      expect(await chunksIn(b1.id)).toEqual(b1Before);
    });

    it('finishes an interrupted delete rather than erroring on it', async () => {
      const ownerId = newOwner();
      const created = await source(ownerId, 'Half deleted');
      const fileName = await upload(ownerId, created.id);

      await deleteDocument({ ownerId, dataSourceId: created.id, fileName });
      expect(await chunksIn(created.id)).toEqual([]);

      await expect(
        deleteDataSource({ ownerId, id: created.id }),
      ).resolves.toMatchObject({ id: created.id, deletedChunkCount: 0 });

      const remaining = await listDataSources({ ownerId });
      expect(remaining).toEqual([]);
    });
  });
});
