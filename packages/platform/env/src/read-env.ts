/**
 * Read `key` from `process.env`; `undefined` in the browser, where `process`
 * does not exist. Bundlers cannot statically inline `process.env[key]`.
 */
export function readEnv(key: string) {
  return typeof process === 'undefined' ? undefined : process.env[key];
}
