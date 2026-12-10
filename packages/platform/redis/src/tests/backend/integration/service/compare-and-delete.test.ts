import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { nsKey, redis } from '../../../../client';
import { flushTestDb } from '../../../../testing';

const lockKey = nsKey('cad-test', 'lock');

beforeEach(async () => {
  await flushTestDb();
});
afterEach(async () => {
  await flushTestDb();
});

describe('compareAndDelete', () => {
  it('deletes the key when the value still matches', async () => {
    await redis.set(lockKey, 'owner-a');

    expect(await redis.compareAndDelete(lockKey, 'owner-a')).toBe(true);
    expect(await redis.get(lockKey)).toBeNull();
  });

  it('leaves a key held by another owner untouched', async () => {
    await redis.set(lockKey, 'owner-b', { EX: 60 });

    expect(await redis.compareAndDelete(lockKey, 'owner-a')).toBe(false);
    expect(await redis.get(lockKey)).toBe('owner-b');
    expect(await redis.ttl(lockKey)).toBeGreaterThan(0);
  });

  it('reports false for a key that is already gone', async () => {
    expect(await redis.compareAndDelete(lockKey, 'owner-a')).toBe(false);
  });

  it('admits exactly one winner when the same owner releases concurrently', async () => {
    await redis.set(lockKey, 'owner-a');

    const results = await Promise.all([
      redis.compareAndDelete(lockKey, 'owner-a'),
      redis.compareAndDelete(lockKey, 'owner-a'),
      redis.compareAndDelete(lockKey, 'owner-a'),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await redis.get(lockKey)).toBeNull();
  });

  it('does not clobber a lock re-acquired after the old owner’s TTL lapsed', async () => {
    await redis.set(lockKey, 'owner-a', { PX: 20 });
    await new Promise((resolve) => setTimeout(resolve, 40));
    const reacquired = await redis.set(lockKey, 'owner-b', {
      NX: true,
      EX: 60,
    });
    expect(reacquired).not.toBeNull();

    expect(await redis.compareAndDelete(lockKey, 'owner-a')).toBe(false);
    expect(await redis.get(lockKey)).toBe('owner-b');
  });
});
