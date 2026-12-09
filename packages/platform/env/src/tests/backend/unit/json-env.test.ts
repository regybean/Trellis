import { createEnv } from '@t3-oss/env-core';
import { describe, expect, it } from 'vitest';
import { z } from 'zod/v4';

import { jsonEnv } from '../../../json-env';
import { withProfiles } from '../../../profiles';

const provider = z.discriminatedUnion('provider', [
  z.object({ provider: z.literal('ollama'), baseUrl: z.url() }),
  z.object({ provider: z.literal('bedrock'), region: z.string().nonempty() }),
]);

const AUTHORED_LIMITS = { Basic: 250, Pro: 1600 };

function sampleEnv(runtimeEnv: Record<string, string | undefined> = {}) {
  return createEnv({
    isServer: true,
    clientPrefix: 'NEXT_PUBLIC_',
    client: {},
    server: {
      LIMITS: jsonEnv(z.record(z.string(), z.coerce.number().int().positive())),
      MODEL: jsonEnv(provider),
      ENABLED: jsonEnv(z.boolean()),
    },
    createFinalSchema: (shape) =>
      withProfiles(shape, 'development', {
        default: {
          LIMITS: AUTHORED_LIMITS,
          MODEL: { provider: 'ollama', baseUrl: 'http://localhost:11434/v1' },
          ENABLED: true,
        },
      }),
    runtimeEnv,
    emptyStringAsUndefined: true,
  });
}

describe('jsonEnv — the authored literal', () => {
  it('resolves from the profile when the environment says nothing', () => {
    expect(sampleEnv().LIMITS).toEqual(AUTHORED_LIMITS);
  });

  it('still validates the literal rather than waving it through', () => {
    expect(() =>
      createEnv({
        isServer: true,
        clientPrefix: 'NEXT_PUBLIC_',
        client: {},
        server: { HOSTS: jsonEnv(z.array(z.url())) },
        createFinalSchema: (shape) =>
          withProfiles(shape, 'development', {
            default: { HOSTS: ['not-a-url'] },
          }),
        runtimeEnv: {},
        emptyStringAsUndefined: true,
      }),
    ).toThrow(/HOSTS/);
  });
});

describe('jsonEnv — the environment override', () => {
  it('takes a JSON object from the environment', () => {
    const env = sampleEnv({ LIMITS: '{"Basic":10}' });

    expect(env.LIMITS).toEqual({ Basic: 10 });
  });

  it('takes a whole discriminated-union variant as one document', () => {
    const env = sampleEnv({
      MODEL: '{"provider":"bedrock","region":"eu-west-2"}',
    });

    expect(env.MODEL).toEqual({ provider: 'bedrock', region: 'eu-west-2' });
  });

  it('reads a boolean as JSON, so "false" is false', () => {
    expect(sampleEnv({ ENABLED: 'false' }).ENABLED).toBe(false);
  });

  it('rejects a value the schema does not accept, JSON or not', () => {
    expect(() => sampleEnv({ LIMITS: '{"Basic":-1}' })).toThrow(/LIMITS/);
  });

  it('names the key when the override is not JSON at all', () => {
    expect(() => sampleEnv({ MODEL: 'bedrock' })).toThrow(/MODEL/);
  });

  it('falls back to the authored value when the variable is empty', () => {
    expect(sampleEnv({ LIMITS: '' }).LIMITS).toEqual(AUTHORED_LIMITS);
  });
});
