import { nsKey } from '@acme/redis';

export const ingestProgressKey = (userId: string) =>
  nsKey('ingest', 'progress', userId);
