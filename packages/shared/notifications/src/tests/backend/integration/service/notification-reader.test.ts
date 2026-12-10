import { describe, expect, it, vi } from 'vitest';

import { redis } from '@acme/redis';

import type { NotificationEntry } from '../../../../api/services/notification-stream';
import { notificationKey } from '../../../../api/notification-keys';
import { tailNotifications } from '../../../../api/services/notification-stream';
import { publish } from '../../../../api/services/publish';

function entryOf(result: IteratorResult<NotificationEntry, void>) {
  if (result.done) throw new Error('expected the reader to yield an entry');
  return result.value;
}

async function seedRaw(uid: string, id: string, message: string) {
  const payload = JSON.stringify({
    id: `env-${message}`,
    kind: 'test',
    level: 'info',
    message,
    createdAt: new Date().toISOString(),
  });
  await redis.xAdd(notificationKey(uid), id, { payload });
}

const hoursAhead = (n: number) => `${Date.now() + n * 3_600_000}-0`;

describe('tailNotifications', () => {
  const userId = 'user-reader';

  it('tails from now on a fresh connect — skips the pre-existing backlog', async () => {
    await seedRaw(userId, '1-0', 'ancient');

    const controller = new AbortController();
    const gen = await tailNotifications(userId, null, controller.signal);

    await seedRaw(userId, hoursAhead(1), 'fresh');

    const first = await gen.next();
    controller.abort();

    expect(first.done).toBe(false);
    expect(entryOf(first).event.message).toBe('fresh');
  });

  it('resumes exclusively after lastEventId (never re-reads a delivered entry)', async () => {
    await publish(userId, { kind: 'test', level: 'info', message: 'A' });
    await publish(userId, { kind: 'test', level: 'info', message: 'B' });

    const entries = await redis.xRange(notificationKey(userId), '-', '+');
    const [entryA] = entries;
    if (!entryA) throw new Error('expected seeded entries');
    const idA = entryA[0];

    const controller = new AbortController();
    const gen = await tailNotifications(userId, idA, controller.signal);

    const next = await gen.next();
    controller.abort();

    expect(entryOf(next).event.message).toBe('B');
  });

  it('never self-closes — yields across polls until aborted', async () => {
    const controller = new AbortController();
    const gen = await tailNotifications(userId, null, controller.signal);

    await seedRaw(userId, hoursAhead(1), 'one');
    const r1 = await gen.next();
    expect(entryOf(r1).event.message).toBe('one');

    await seedRaw(userId, hoursAhead(2), 'two');
    const r2 = await gen.next();
    expect(entryOf(r2).event.message).toBe('two');

    controller.abort();
    const r3 = await gen.next();
    expect(r3.done).toBe(true);
  });

  it('is immune to host/Redis clock skew — a fresh reader still skips the backlog and delivers new', async () => {
    await publish(userId, { kind: 'test', level: 'info', message: 'backlog' });

    const skew = vi
      .spyOn(Date, 'now')
      .mockReturnValue(Date.now() + 60 * 60 * 1000);

    const controller = new AbortController();
    const gen = await tailNotifications(userId, null, controller.signal);

    await publish(userId, { kind: 'test', level: 'info', message: 'live' });

    const first = await gen.next();
    controller.abort();
    skew.mockRestore();

    expect(entryOf(first).event.message).toBe('live');
  });
});
