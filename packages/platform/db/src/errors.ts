function rootCause(error: unknown) {
  let current: unknown = error;
  while (current instanceof Error && current.cause != null) {
    current = current.cause;
  }
  return current;
}

const UNIQUE_VIOLATION = '23505';

/**
 * Did this error come from a unique index, and optionally from THAT one?
 *
 * Pass the constraint name wherever the statement touches a table with more
 * than one unique index: without it, a collision on an unrelated index is
 * reported as the one the caller happened to be expecting.
 */
export function isUniqueViolation(error: unknown, constraint?: string) {
  const cause = rootCause(error);
  if (!(cause instanceof Error) || !('code' in cause)) return false;
  if (cause.code !== UNIQUE_VIOLATION) return false;
  if (constraint === undefined) return true;
  return 'constraint_name' in cause && cause.constraint_name === constraint;
}
