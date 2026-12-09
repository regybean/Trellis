import type { EnvRecord } from './dotenv';
import { isSecretKey } from './classify';

/**
 * The environment a `.env` should hold: every key the example declares, in
 * example order, with secrets filled from the vault.
 *
 * A secret the vault does not hold yet composes to empty — the same thing the
 * example says — rather than being dropped, so the key still appears in the
 * file for someone to fill in.
 */
export function composeDesired({
  example,
  vault,
}: {
  example: EnvRecord;
  vault: EnvRecord;
}): EnvRecord {
  const desired: EnvRecord = {};
  for (const [key, exampleValue] of Object.entries(example)) {
    desired[key] = isSecretKey(key, example)
      ? (vault[key] ?? '')
      : exampleValue;
  }
  return desired;
}

/** What `sensitiveOnly` found: the payload to push, and what it refused to. */
export interface SensitivePayload {
  /** The secret keys and their local values, in local file order. */
  payload: EnvRecord;
  /** Local keys the example does not declare — skipped, never pushed. */
  undeclared: string[];
}

/**
 * Reduce a filled env file to the keys the vault may hold.
 *
 * A key the example does not declare is reported rather than pushed.
 */
export function sensitiveOnly({
  example,
  local,
}: {
  example: EnvRecord;
  local: EnvRecord;
}): SensitivePayload {
  const payload: EnvRecord = {};
  const undeclared: string[] = [];
  for (const [key, value] of Object.entries(local)) {
    if (!(key in example)) {
      undeclared.push(key);
      continue;
    }
    if (isSecretKey(key, example)) payload[key] = value;
  }
  return { payload, undeclared };
}
