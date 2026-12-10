import { describe, expect, it } from 'vitest';

import { resolveNodeEnv } from '../../../node-env';

describe('resolveNodeEnv', () => {
  it.each(['development', 'production', 'test'])(
    'returns %s unchanged',
    (value) => {
      expect(resolveNodeEnv(value)).toBe(value);
    },
  );

  it('falls back to production when the variable is absent', () => {
    const environmentWithoutNodeEnv: Record<string, string | undefined> = {};

    expect(resolveNodeEnv(environmentWithoutNodeEnv.NODE_ENV)).toBe(
      'production',
    );
  });

  it.each(['', 'staging', 'Production', 'dev'])(
    'falls back to production for the unrecognised value %o',
    (value) => {
      expect(resolveNodeEnv(value)).toBe('production');
    },
  );
});
