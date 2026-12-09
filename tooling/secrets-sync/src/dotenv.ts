/** A dotenv file reduced to its key/value pairs, in file order. */
export type EnvRecord = Record<string, string>;

const ASSIGNMENT = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/;

const BARE_VALUE = /^[A-Za-z0-9_./:-]*$/;

const ESCAPE = /\\(.)/g;

function unescapeValue(raw: string) {
  return raw.replace(ESCAPE, (match, char: string) => {
    if (char === 'n') return '\n';
    if (char === '"' || char === '\\') return char;
    return match;
  });
}

function escapeValue(value: string) {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n');
}

/**
 * Read a dotenv file's text into a record. Comments, blank lines and anything
 * that is not an assignment are skipped; a repeated key takes its last value.
 */
export function parseEnvFile(text: string): EnvRecord {
  const env: EnvRecord = {};
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = ASSIGNMENT.exec(trimmed);
    if (!match?.[1]) continue;
    const value = match[2] ?? '';
    const quoted = /^"(.*)"$/.exec(value);
    env[match[1]] =
      quoted?.[1] === undefined ? value : unescapeValue(quoted[1]);
  }
  return env;
}

/**
 * Write a record back out as dotenv text, one assignment per line in record
 * order, with a trailing newline.
 */
export function serializeEnv(env: EnvRecord): string {
  const lines = Object.entries(env).map(([key, value]) =>
    BARE_VALUE.test(value)
      ? `${key}=${value}`
      : `${key}="${escapeValue(value)}"`,
  );
  return lines.length > 0 ? `${lines.join('\n')}\n` : '';
}
