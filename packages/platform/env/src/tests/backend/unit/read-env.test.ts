import { afterEach, describe, expect, it, vi } from 'vitest';

import { readEnv } from '../../../read-env';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('readEnv', () => {
  it('reads the variable', () => {
    vi.stubEnv('ACME_READ_ENV_PROBE', 'set');

    expect(readEnv('ACME_READ_ENV_PROBE')).toBe('set');
  });

  it('is undefined when the variable is unset, so the profile value applies', () => {
    expect(readEnv('ACME_READ_ENV_ABSENT')).toBeUndefined();
  });

  it('is undefined where there is no process at all', () => {
    const realProcess = globalThis.process;
    Reflect.deleteProperty(globalThis, 'process');
    let value: string | undefined;
    try {
      value = readEnv('ACME_READ_ENV_PROBE');
    } finally {
      globalThis.process = realProcess;
    }

    expect(value).toBeUndefined();
  });
});
