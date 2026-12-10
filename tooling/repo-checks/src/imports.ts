import { builtinModules } from 'node:module';
import ts from 'typescript';

import type { Violations } from '@acme/workspace-graph';
import { collectViolations } from '@acme/workspace-graph';

import type { PackageIo } from './io';
import { acmeBlock } from './manifest';

export const DEPENDENCY_FIELDS: readonly string[] = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
];

export const SUPPRESSION_KEY = 'undeclaredImports';

export const IMPORTS_HELP = `Every external package a package's source imports is declared in that package's own package.json (any dependency field). A deliberate exception goes in that package's \`acme.${SUPPRESSION_KEY}\` with a written reason. See tooling/repo-checks/src/imports.ts.`;

const SOURCE_EXTENSIONS = [
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
];

const BUILTINS = new Set([
  ...builtinModules,
  ...builtinModules.map((name) => `node:${name}`),
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const isSource = (rel: string) =>
  !rel.endsWith('/') && SOURCE_EXTENSIONS.some((ext) => rel.endsWith(ext));

export function specifierPackage(specifier: string): string | undefined {
  if (specifier === '' || BUILTINS.has(specifier)) return undefined;
  if (/^[./~#]/.test(specifier)) return undefined;

  const [first, second] = specifier.split('/');
  if (first === undefined || first === '') return undefined;

  if (first.startsWith('@')) {
    return second === undefined || second === ''
      ? undefined
      : `${first}/${second}`;
  }
  return first;
}

export function importedPackages(text: string): string[] {
  const { importedFiles } = ts.preProcessFile(text, true, true);

  const names = new Set<string>();
  for (const { fileName } of importedFiles) {
    const name = specifierPackage(fileName);
    if (name !== undefined) names.add(name);
  }
  return [...names].sort();
}

export function declaredPackages(
  manifest: Readonly<Record<string, unknown>>,
): Set<string> {
  const declared = new Set<string>();
  for (const field of DEPENDENCY_FIELDS) {
    const entry = manifest[field];
    if (!isRecord(entry)) continue;
    for (const name of Object.keys(entry)) declared.add(name);
  }
  return declared;
}

export function suppressions(manifest: Readonly<Record<string, unknown>>): {
  readonly reasons: Map<string, string>;
  readonly errors: readonly string[];
} {
  const declared = acmeBlock(manifest)?.[SUPPRESSION_KEY];
  const reasons = new Map<string, string>();
  const errors: string[] = [];

  if (declared === undefined) return { reasons, errors };
  if (!isRecord(declared)) {
    return {
      reasons,
      errors: [`acme.${SUPPRESSION_KEY} must be an object of import -> reason`],
    };
  }

  for (const [name, reason] of Object.entries(declared)) {
    if (typeof reason !== 'string' || reason.trim() === '') {
      errors.push(
        `acme.${SUPPRESSION_KEY}.${name} needs a written reason (a non-empty string)`,
      );
      continue;
    }
    reasons.set(name, reason);
  }

  return { reasons, errors };
}

export function checkImports(io: PackageIo): Violations {
  const violations = collectViolations();
  const packages = io.packages();
  const workspaceNames = new Set(
    packages.flatMap((pkg) => (pkg.declaredName ? [pkg.declaredName] : [])),
  );

  for (const pkg of packages) {
    const declared = declaredPackages(pkg.manifest);
    const { reasons, errors } = suppressions(pkg.manifest);
    for (const error of errors) violations.error(`${pkg.name}: ${error}`);

    const unsuppressed = new Set(reasons.keys());
    const undeclared = new Map<string, string>();

    for (const rel of io.files(pkg)) {
      if (!isSource(rel)) continue;

      for (const name of importedPackages(io.read(pkg, rel))) {
        if (workspaceNames.has(name)) continue;
        if (declared.has(name)) continue;
        if (reasons.has(name)) {
          unsuppressed.delete(name);
          continue;
        }
        if (!undeclared.has(name)) undeclared.set(name, rel);
      }
    }

    for (const [name, rel] of undeclared) {
      violations.error(
        `${pkg.name}: imports \`${name}\` (${rel}) but declares it in no dependency field of ${pkg.rel}/package.json`,
      );
    }

    for (const name of unsuppressed) {
      violations.error(
        `${pkg.name}: acme.${SUPPRESSION_KEY}.${name} suppresses an import the package no longer makes — delete it`,
      );
    }
  }

  return violations;
}
