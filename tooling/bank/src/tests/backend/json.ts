import { readFileSync } from 'node:fs';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readJson(path: string): unknown {
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
  return parsed;
}

export function stringField(value: unknown, field: string) {
  if (!isRecord(value)) return undefined;
  const entry = value[field];
  return typeof entry === 'string' ? entry : undefined;
}

export function stringMap(
  value: unknown,
  field: string,
): Record<string, string> {
  if (!isRecord(value)) return {};
  const entry = value[field];
  if (!isRecord(entry)) return {};

  return Object.fromEntries(
    Object.entries(entry).flatMap(([key, item]) =>
      typeof item === 'string' ? [[key, item]] : [],
    ),
  );
}

export function stringList(value: unknown, field: string): string[] {
  if (!isRecord(value)) return [];
  const entry = value[field];
  if (!Array.isArray(entry)) return [];
  return entry.filter((item): item is string => typeof item === 'string');
}

export function recordList(value: unknown, field: string) {
  if (!isRecord(value)) return [];
  const entry = value[field];
  if (!Array.isArray(entry)) return [];
  return entry.filter(isRecord);
}
