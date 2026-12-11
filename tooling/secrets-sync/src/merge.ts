import type { EnvRecord } from './dotenv';

/** A key both sides hold, with different values. */
export interface ValueConflict {
  key: string;
  source: string;
  destination: string;
}

/** What comparing the two sides turned up. */
export interface EnvDiff {
  /** Keys only the destination holds — the ones an overwrite would drop. */
  destinationOnly: string[];
  /** Keys both sides hold with different values. */
  differing: ValueConflict[];
}

/** Compare the two sides. A key empty on both sides is identical. */
export function diff({
  source,
  destination,
}: {
  source: EnvRecord;
  destination: EnvRecord;
}): EnvDiff {
  const destinationOnly = Object.keys(destination).filter(
    (key) => !(key in source),
  );
  const differing: ValueConflict[] = [];
  for (const [key, value] of Object.entries(source)) {
    if (!(key in destination)) continue;
    const current = destination[key];
    if (current !== undefined && current !== value) {
      differing.push({ key, source: value, destination: current });
    }
  }
  return { destinationOnly, differing };
}

/** How to resolve what the diff turned up. */
export interface MergeOptions {
  source: EnvRecord;
  destination: EnvRecord;
  /** Keep the destination's own keys rather than dropping them. */
  keepExtra: boolean;
  /** For keys both sides hold, take the source's value over the destination's. */
  preferSource: boolean;
}

/**
 * Combine the two sides into what the destination should become.
 *
 * - `preferSource: false`: destination unchanged, new source keys appended.
 * - `preferSource` + `keepExtra`: source, then destination-only keys.
 * - `preferSource` alone: source only.
 */
export function merge({
  source,
  destination,
  keepExtra,
  preferSource,
}: MergeOptions): EnvRecord {
  if (!preferSource) {
    const merged: EnvRecord = { ...destination };
    for (const [key, value] of Object.entries(source)) {
      if (!(key in destination)) merged[key] = value;
    }
    return merged;
  }
  if (!keepExtra) return { ...source };
  const merged: EnvRecord = { ...source };
  for (const [key, value] of Object.entries(destination)) {
    if (!(key in source)) merged[key] = value;
  }
  return merged;
}
