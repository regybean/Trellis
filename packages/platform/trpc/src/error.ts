import { logger } from '@acme/logger';

/** Walk the `.cause` chain to the deepest error. */
export function rootCause(error: unknown) {
  let current: unknown = error;
  while (current instanceof Error && current.cause != null) {
    current = current.cause;
  }
  return current;
}

interface OnErrorOpts {
  error: Error;
  path?: string;
}

/**
 * Structured `onError` logger for the tRPC fetch handler: logs the path, the
 * root cause, and its Postgres `code` when present.
 */
export function logTRPCError({ error, path }: OnErrorOpts) {
  const cause = rootCause(error);
  const causeMessage = cause instanceof Error ? cause.message : String(cause);
  const pgCode =
    cause instanceof Error && 'code' in cause ? cause.code : undefined;

  logger.error(
    { path: path ?? '<no-path>', err: error, causeMessage, pgCode },
    `❌ tRPC failed on ${path ?? '<no-path>'}`,
  );
}
