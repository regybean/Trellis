/**
 * The three `NODE_ENV` values every feature's env validates to. Kept as a
 * literal union rather than bare `string` so the MSW test seam (`'test'`) and
 * the dev `loggerLink` (`'development'`) switch on a closed set the compiler
 * checks.
 */
export type NodeEnv = 'development' | 'production' | 'test';

const NODE_ENVS: readonly NodeEnv[] = ['development', 'production', 'test'];

/**
 * Narrow a possibly-absent raw `NODE_ENV` to {@link NodeEnv} — the shape the
 * raw environment actually has.
 *
 * Absent or unrecognised resolves to `'production'`, the one value that
 * switches on no development-only or test-only behaviour. A missing variable
 * therefore cannot hand a deployed process the dev logger link or the MSW seam;
 * the worst it can do is withhold them locally, which is visible immediately.
 */
export function resolveNodeEnv(raw: string | undefined) {
  return NODE_ENVS.find((candidate) => candidate === raw) ?? 'production';
}
