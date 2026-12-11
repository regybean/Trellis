function rootCause(error: unknown) {
  let current: unknown = error;
  while (current instanceof Error && current.cause != null) {
    current = current.cause;
  }
  return current;
}

const UNIQUE_VIOLATION = '23505';

/** Whether `error` is a unique-index violation, optionally on `constraint`. */
export function isUniqueViolation(error: unknown, constraint?: string) {
  const cause = rootCause(error);
  if (!(cause instanceof Error) || !('code' in cause)) return false;
  if (cause.code !== UNIQUE_VIOLATION) return false;
  if (constraint === undefined) return true;
  return 'constraint_name' in cause && cause.constraint_name === constraint;
}
