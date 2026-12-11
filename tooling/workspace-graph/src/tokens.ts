import path from 'node:path';

import type { WorkspacePackage } from './workspace';

/**
 * The package a CLI token names (full name, unscoped tail, or directory), or
 * `undefined` when none does.
 *
 * @throws when the token is a tail two packages share.
 */
export function matchToken(
  token: string,
  packages: readonly WorkspacePackage[],
): WorkspacePackage | undefined {
  const exact = packages.find((pkg) => pkg.name === token);
  if (exact) return exact;

  const candidates = packages.filter(
    (pkg) => pkg.name.endsWith(`/${token}`) || path.basename(pkg.dir) === token,
  );
  if (candidates.length > 1) {
    const names = candidates.map((pkg) => pkg.name).join(', ');
    throw new Error(`"${token}" is ambiguous — it could mean ${names}`);
  }
  return candidates[0];
}

/**
 * The package a CLI token names.
 *
 * @param what Noun used in the error when the token names nothing, e.g. `app`.
 * @throws when the token names nothing, or two things.
 */
export function resolveToken(
  token: string,
  packages: readonly WorkspacePackage[],
  what = 'package',
): WorkspacePackage {
  const match = matchToken(token, packages);
  if (!match) throw new Error(`unknown ${what} "${token}"`);
  return match;
}
