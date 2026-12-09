import { afterEach, describe, expect, it, vi } from 'vitest';

// See ../../../../docs/adr/0002-per-app-redis-namespace.md

const loadClient = async (webapp?: string) => {
  vi.resetModules();
  vi.stubEnv('IS_NEXT_BUILD', 'true');
  vi.stubEnv('REDIS_URL', 'redis://localhost:6379');

  if (webapp === undefined) {
    vi.stubEnv('CI', 'true');
    vi.stubEnv('NEXT_PUBLIC_WEBAPP', '');
  } else {
    vi.stubEnv('NEXT_PUBLIC_WEBAPP', webapp);
  }

  return import('../../../client');
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('nsKey', () => {
  it('prefixes the key with the app namespace', async () => {
    const { nsKey } = await loadClient('demo_app');

    expect(nsKey('credits', 'user_1', 'pro')).toBe(
      'demo_app:credits:user_1:pro',
    );
    expect(nsKey('stripe', 'user', 'user_1')).toBe(
      'demo_app:stripe:user:user_1',
    );
  });

  it('joins parts with colons before prefixing', async () => {
    const { nsKey } = await loadClient('other_app');

    expect(nsKey('jobs')).toBe('other_app:jobs');
  });

  it('leaves keys raw with no leading colon when the namespace is empty', async () => {
    const { nsKey } = await loadClient();

    expect(nsKey('credits', 'user_1', 'pro')).toBe('credits:user_1:pro');
    expect(nsKey('jobs')).toBe('jobs');
  });
});
