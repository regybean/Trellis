// See tooling/secrets-sync/docs/adr/0001-pluggable-secrets-sync.md
import type { EnvRecord } from './dotenv';

const PUBLIC_PREFIX = 'NEXT_PUBLIC_';

/**
 * A key is secret exactly when the example declares it empty and it is not
 * publicly prefixed. A key the example does not declare is not secret.
 */
export function isSecretKey(key: string, example: EnvRecord): boolean {
  return !key.startsWith(PUBLIC_PREFIX) && example[key] === '';
}

/** The example's secret keys, in example order. */
export function secretKeys(example: EnvRecord): string[] {
  return Object.keys(example).filter((key) => isSecretKey(key, example));
}
