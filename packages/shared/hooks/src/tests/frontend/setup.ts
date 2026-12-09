import 'fake-indexeddb/auto';

import { IDBFactory } from 'fake-indexeddb';
import { beforeEach } from 'vitest';

// See ../../../docs/adr/0001-per-query-indexeddb-persister.md
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});
