/**
 * Whether `createEnv` skips validation: always for lint or a production build,
 * never under vitest, otherwise only in CI. Next sets `NEXT_PHASE` after
 * `next.config.js` loads env, so builds are detected via `IS_NEXT_BUILD`.
 */
export function shouldSkipEnvValidation() {
  if (process.env.npm_lifecycle_event === 'lint') return true;
  if (process.env.IS_NEXT_BUILD) return true;
  if (process.env.NEXT_PHASE === 'phase-production-build') return true;
  if (process.env.VITEST) return false;
  return !!process.env.CI;
}
