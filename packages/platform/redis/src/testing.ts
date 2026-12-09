import type { InfraDescriptor } from '@acme/test-utils/infra';

export const redisContainer: InfraDescriptor = {
  name: 'redis',
  image: 'redis:alpine',
  containerPort: 6379,
  wait: { kind: 'log', pattern: 'Ready to accept connections' },
  provides: (host, port) => ({
    REDIS_URL: `redis://${host}:${port}`,
  }),
};

/**
 * Flush this suite's Redis logical DB for test isolation. Call from
 * `beforeEach`/`afterEach`. Connects lazily if the client isn't open yet.
 */
export async function flushTestDb() {
  const { redis } = await import('./client');
  if (!redis.isOpen) {
    await redis.connect();
  }
  await redis.flushDb();
}
