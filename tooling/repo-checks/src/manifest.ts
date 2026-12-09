const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function acmeBlock(
  manifest: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> | undefined {
  return isRecord(manifest.acme) ? manifest.acme : undefined;
}

export function scriptNames(
  manifest: Readonly<Record<string, unknown>>,
): string[] {
  if (!isRecord(manifest.scripts)) return [];
  return Object.entries(manifest.scripts)
    .filter(([, command]) => typeof command === 'string' && command !== '')
    .map(([name]) => name);
}
