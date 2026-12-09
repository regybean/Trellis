import type { NamespacedKey } from './client';
import { redis } from './client';

export interface StreamEntry<T> {
  id: string;
  event: T;
}

export interface StreamCodec<T> {
  encode: (event: T) => Record<string, string>;
  decode: (fields: Record<string, string>) => T;
}

export interface TailOptions<T> {
  pollMinMs: number;
  pollMaxMs: number;
  signal?: AbortSignal;
  keepGoing?: (cursor: string) => boolean | Promise<boolean>;
  transform?: (batch: StreamEntry<T>[]) => Iterable<StreamEntry<T>>;
}

const foldFields = (fields: string[]) => {
  const pairs: [string, string][] = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const key = fields.at(i);
    const value = fields.at(i + 1);
    if (key !== undefined && value !== undefined) pairs.push([key, value]);
  }
  return Object.fromEntries<string>(pairs);
};

const delay = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

export const HEAD_CURSOR = '0-0';

export interface DurableStreamOptions<T> {
  key: NamespacedKey;
  ttlSeconds: number;
  codec: StreamCodec<T>;
  maxlen?: number;
}

export function createDurableStream<T>({
  key,
  ttlSeconds,
  codec,
  maxlen,
}: DurableStreamOptions<T>) {
  const decodeEntry = ([id, fields]: readonly [string, string[]]) => ({
    id,
    event: codec.decode(foldFields(fields)),
  });

  return {
    async write(event: T) {
      await redis.xAddWithTtl(
        key,
        '*',
        codec.encode(event),
        ttlSeconds,
        maxlen === undefined ? undefined : { MAXLEN: maxlen },
      );
    },

    async lastId(): Promise<string | null> {
      const [entry] = await redis.xRevRange(key, '+', '-', { COUNT: 1 });
      return entry?.[0] ?? null;
    },

    async read(start = '-', end = '+'): Promise<StreamEntry<T>[]> {
      const entries = await redis.xRange(key, start, end);
      return entries.map((entry) => decodeEntry(entry));
    },

    async *tail(
      startCursor: string,
      { pollMinMs, pollMaxMs, signal, keepGoing, transform }: TailOptions<T>,
    ): AsyncGenerator<StreamEntry<T>> {
      let cursor = startCursor;
      let idleMs = pollMinMs;
      let draining = false;

      while (!signal?.aborted) {
        const entries = await redis.xRange(key, `(${cursor}`, '+');
        const batch = entries.map((entry) => decodeEntry(entry));

        for (const entry of transform ? transform(batch) : batch) {
          yield entry;
        }
        const lastRaw = entries.at(-1);
        if (lastRaw) cursor = lastRaw[0];

        if (draining) return;

        if (keepGoing && !(await keepGoing(cursor))) {
          draining = true;
          continue;
        }

        idleMs =
          entries.length > 0 ? pollMinMs : Math.min(idleMs * 2, pollMaxMs);
        await delay(idleMs, signal);
      }
    },
  };
}
