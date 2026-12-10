import type { Violations } from '@acme/workspace-graph';
import { collectViolations } from '@acme/workspace-graph';

import type { PackageIo } from './io';

export const ALLOWED_KEYS: ReadonlyMap<string, string> = new Map([
  ['.', 'main entry'],
  ['./server', 'role: server runtime'],
  ['./schema', 'role: db schema'],
  ['./env', "role: the slice's one env factory, config and secrets"],
  ['./testing', "role: backend/test helpers shipped for consumers' suites"],
  ['./handler', 'seam, @acme/trpc: framework-parametric fetch handler'],
  ['./server-next', 'seam, @acme/billing: Next-specific server adapter'],
  ['./ownership-trpc', 'seam, @acme/rag: cross-feature ownership middleware'],
]);

const TYPES_RE = /^\.\/dist\/[\w./-]+\.d\.ts$/;
const DEFAULT_RE = /^\.\/src\/[\w./-]+\.ts$/;

export const EXPORTS_HELP =
  'Subpath keys come from the bounded vocabulary, and every entry maps `types` to ./dist and `default` to ./src.';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function validateExports(name: string, exportsMap: unknown): string[] {
  if (exportsMap === undefined) return [];

  if (!isRecord(exportsMap)) {
    return [`${name}: "exports" must be an object map of subpath -> entry`];
  }

  const errors: string[] = [];

  for (const [key, entry] of Object.entries(exportsMap)) {
    if (!ALLOWED_KEYS.has(key)) {
      errors.push(
        `${name}: export key \`${key}\` is not in the allowed vocabulary (${[...ALLOWED_KEYS.keys()].join(', ')}). Register it in tooling/repo-checks/src/exports.ts if it is a deliberate new role/seam.`,
      );
      continue;
    }

    if (!isRecord(entry)) {
      errors.push(
        `${name}: export \`${key}\` must be a { types, default } object`,
      );
      continue;
    }

    const extraKeys = Object.keys(entry).filter(
      (candidate) => candidate !== 'types' && candidate !== 'default',
    );
    if (extraKeys.length > 0) {
      errors.push(
        `${name}: export \`${key}\` has unexpected keys: ${extraKeys.join(', ')} (only "types" and "default" are allowed)`,
      );
    }

    if (typeof entry.types !== 'string' || !TYPES_RE.test(entry.types)) {
      errors.push(
        `${name}: export \`${key}\`.types must match ./dist/<name>.d.ts (got \`${String(entry.types)}\`)`,
      );
    }
    if (typeof entry.default !== 'string' || !DEFAULT_RE.test(entry.default)) {
      errors.push(
        `${name}: export \`${key}\`.default must match ./src/<name>.ts (got \`${String(entry.default)}\`)`,
      );
    }
  }

  return errors;
}

export const isGoverned = (rel: string) => rel.startsWith('packages/');

export function checkExports(io: PackageIo): Violations {
  const violations = collectViolations();

  for (const pkg of io.packages()) {
    if (!isGoverned(pkg.rel)) continue;
    for (const error of validateExports(pkg.name, pkg.manifest.exports)) {
      violations.error(error);
    }
  }

  return violations;
}
