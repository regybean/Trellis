/** One key per line, as a bullet. Empty in, empty out. */
export function renderKeyList(keys: string[]): string {
  return keys.map((key) => `  - ${key}\n`).join('');
}

/** A conflicting key and its two values, already assigned to their captions. */
export interface ConflictRow {
  key: string;
  left: string;
  right: string;
}

/** Each conflicting key with both values under it, under caller-supplied captions. */
export function renderConflicts(
  rows: ConflictRow[],
  captions: { left: string; right: string },
): string {
  const width = Math.max(captions.left.length, captions.right.length) + 2;
  const caption = (text: string) => `${text}:`.padEnd(width);
  return rows
    .map(
      (row) =>
        `  ${row.key}\n` +
        `    ${caption(captions.left)}${row.left}\n` +
        `    ${caption(captions.right)}${row.right}\n`,
    )
    .join('');
}
