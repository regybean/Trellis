import 'server-only';

import { TRPCError } from '@trpc/server';

import {
  DataSourceNameConflictError,
  DataSourceOwnershipError,
  DataSourceQuotaError,
} from './data-source';
import { assertThreadOwned, ThreadOwnershipError } from './ownership';

// See ../docs/adr/0004-thread-ownership-rule-and-its-one-trpc-adapter.md

export function mapOwnershipError(error: unknown): never {
  if (error instanceof ThreadOwnershipError) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'You do not have access to this conversation',
    });
  }
  throw error;
}

export async function assertOwnedThreadForTRPC(
  threadId: string,
  userId: string,
) {
  try {
    return await assertThreadOwned(threadId, userId);
  } catch (error) {
    mapOwnershipError(error);
  }
}

export function mapDataSourceOwnershipError(error: unknown): never {
  if (error instanceof DataSourceOwnershipError) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'You do not have access to this data source',
    });
  }
  throw error;
}

export function mapDataSourceError(error: unknown): never {
  if (error instanceof DataSourceNameConflictError) {
    throw new TRPCError({
      code: 'CONFLICT',
      message: `You already have a data source called "${error.dataSourceName}"`,
    });
  }
  if (error instanceof DataSourceQuotaError) {
    throw new TRPCError({
      code: 'TOO_MANY_REQUESTS',
      message: `You have reached the limit of ${error.cap} data sources`,
    });
  }
  mapDataSourceOwnershipError(error);
}
