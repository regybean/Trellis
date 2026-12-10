import { afterEach, describe, expect, it, vi } from 'vitest';

async function billingEnvFor(appEnv: string, connection?: string) {
  vi.stubEnv('APP_ENV', appEnv);
  vi.stubEnv('STRIPE_CONNECTION', connection);
  if (appEnv !== 'development') {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_stub');
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'whsec_stub');
  }
  vi.resetModules();
  const { env } = await import('../../../env');
  return env;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('billing env (server)', () => {
  it('development uses localstripe with the local apiBase + checkout paths', async () => {
    const env = await billingEnvFor('development');

    expect(env.STRIPE_CONNECTION).toEqual({
      mode: 'localstripe',
      apiBase: 'http://localhost:8420',
    });
    expect(env.STRIPE_CHECKOUT_SUCCESS_PATH).toBe('/billing?success=true');
    expect(env.STRIPE_CHECKOUT_CANCEL_PATH).toBe('/billing?canceled=true');
  });

  it('staging/production select real Stripe and strip the inherited apiBase', async () => {
    for (const appEnv of ['staging', 'production']) {
      const { STRIPE_CONNECTION } = await billingEnvFor(appEnv);
      expect(STRIPE_CONNECTION).toEqual({ mode: 'real' });
      expect('apiBase' in STRIPE_CONNECTION).toBe(false);
    }
  });

  it('keeps the env-invariant checkout paths across every deploy target', async () => {
    for (const appEnv of ['development', 'staging', 'production']) {
      const env = await billingEnvFor(appEnv);
      expect(env.STRIPE_CHECKOUT_SUCCESS_PATH).toBe('/billing?success=true');
      expect(env.STRIPE_CHECKOUT_CANCEL_PATH).toBe('/billing?canceled=true');
    }
  });

  it('lets a same-named variable retune the connection whole', async () => {
    const env = await billingEnvFor('development', '{"mode":"real"}');

    expect(env.STRIPE_CONNECTION).toEqual({ mode: 'real' });
  });

  it('rejects an override the union does not accept', async () => {
    await expect(
      billingEnvFor('development', '{"mode":"localstripe"}'),
    ).rejects.toThrow(/STRIPE_CONNECTION/);
  });
});
