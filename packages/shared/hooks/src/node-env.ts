export type NodeEnv = 'development' | 'production' | 'test';

const NODE_ENVS: readonly NodeEnv[] = ['development', 'production', 'test'];

/** Narrow a raw `NODE_ENV` to {@link NodeEnv}; absent or unknown → `'production'`. */
export function resolveNodeEnv(raw: string | undefined) {
  return NODE_ENVS.find((candidate) => candidate === raw) ?? 'production';
}
