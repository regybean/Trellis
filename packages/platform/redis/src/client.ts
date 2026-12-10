/* eslint-disable unicorn/prefer-top-level-await */
import Redis from 'ioredis';

import { logger } from '@acme/logger';

import { env } from './env';

const redisOptions = {
  lazyConnect: true,
  retryStrategy(times: number) {
    return Math.min(times * 200, 2000);
  },
};

const namespace = env.NEXT_PUBLIC_WEBAPP;

/**
 * A Redis key or pub/sub channel that has already been namespaced for this app.
 * Branded so the client below accepts *only* keys built by `nsKey` — a raw
 * string is a compile error, not a silently-unprefixed cross-app collision.
 * See ../docs/adr/0002-per-app-redis-namespace.md.
 */
export type NamespacedKey = string & { readonly __brand: 'NamespacedKey' };

/**
 * Build a namespaced key from its colon-joined parts. This is the ONE place the
 * prefix is applied, so it cannot be forgotten: every key-bearing client method
 * demands a `NamespacedKey`, and this is the only way to make one. An empty
 * namespace yields the raw key with no leading colon (the test path).
 *
 *   nsKey('credits', userId, tier) -> '<app>:credits:<user>:<tier>'
 */
export const nsKey = (...parts: string[]): NamespacedKey => {
  const key = parts.join(':');
  return (namespace ? `${namespace}:${key}` : key) as NamespacedKey;
};

// ioredis does not export a clean options-object type for SET; this mirrors the
// full set of SET sub-commands so the facade never silently drops a flag.
interface SetOptions {
  EX?: number;
  PX?: number;
  EXAT?: number;
  PXAT?: number;
  KEEPTTL?: boolean;
  NX?: boolean;
  XX?: boolean;
}

type MessageListener = (message: string, channel: string) => void;

type PMessageListener = (
  message: string,
  channel: string,
  pattern: string,
) => void;

const isActiveStatus = (status: string) =>
  status === 'ready' ||
  status === 'connect' ||
  status === 'connecting' ||
  status === 'reconnecting';

const setNx = (
  raw: Redis,
  key: NamespacedKey,
  value: string,
  options: SetOptions,
) => {
  if (options.EX !== undefined)
    return raw.set(key, value, 'EX', options.EX, 'NX');
  if (options.PX !== undefined)
    return raw.set(key, value, 'PX', options.PX, 'NX');
  if (options.EXAT !== undefined)
    return raw.set(key, value, 'EXAT', options.EXAT, 'NX');
  return raw.set(key, value, 'NX');
};

const setXx = (
  raw: Redis,
  key: NamespacedKey,
  value: string,
  options: SetOptions,
) => {
  if (options.EX !== undefined)
    return raw.set(key, value, 'EX', options.EX, 'XX');
  if (options.PX !== undefined)
    return raw.set(key, value, 'PX', options.PX, 'XX');
  if (options.EXAT !== undefined)
    return raw.set(key, value, 'EXAT', options.EXAT, 'XX');
  return raw.set(key, value, 'XX');
};

const COMPARE_AND_DELETE = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

const setWithTtl = (
  raw: Redis,
  key: NamespacedKey,
  value: string,
  options: SetOptions,
) => {
  if (options.EXAT !== undefined)
    return raw.set(key, value, 'EXAT', options.EXAT);
  if (options.PXAT !== undefined)
    return raw.set(key, value, 'PXAT', options.PXAT);
  if (options.EX !== undefined) return raw.set(key, value, 'EX', options.EX);
  if (options.PX !== undefined) return raw.set(key, value, 'PX', options.PX);
  if (options.KEEPTTL) return raw.set(key, value, 'KEEPTTL');
  return raw.set(key, value);
};

const namespaced = (raw: Redis) => {
  const channelHandlers = new Map<string, (ch: string, msg: string) => void>();
  const patternHandlers = new Map<
    string,
    (pat: string, ch: string, msg: string) => void
  >();

  return {
    get: (key: NamespacedKey) => raw.get(key),
    set: (key: NamespacedKey, value: string, options?: SetOptions) => {
      if (!options) return raw.set(key, value);
      if (options.NX) return setNx(raw, key, value, options);
      if (options.XX) return setXx(raw, key, value, options);
      return setWithTtl(raw, key, value, options);
    },
    decrBy: (key: NamespacedKey, decrement: number) =>
      raw.decrby(key, decrement),
    incrBy: (key: NamespacedKey, increment: number) =>
      raw.incrby(key, increment),
    del: (key: NamespacedKey) => raw.del(key),
    compareAndDelete: async (key: NamespacedKey, expected: string) =>
      (await raw.eval(COMPARE_AND_DELETE, 1, key, expected)) === 1,
    ttl: (key: NamespacedKey) => raw.ttl(key),
    expire: (key: NamespacedKey, seconds: number) => raw.expire(key, seconds),
    expireAt: (key: NamespacedKey, timestamp: number) =>
      raw.expireat(key, timestamp),
    exists: (key: NamespacedKey) => raw.exists(key),
    xAdd: (
      key: NamespacedKey,
      id: string,
      entry: Record<string, string>,
      options?: { MAXLEN?: number },
    ) => {
      const pairs = Object.entries(entry).flat();
      if (options?.MAXLEN !== undefined) {
        return raw.xadd(key, 'MAXLEN', '~', options.MAXLEN, id, ...pairs);
      }
      return raw.xadd(key, id, ...pairs);
    },
    xAddWithTtl: (
      key: NamespacedKey,
      id: string,
      entry: Record<string, string>,
      ttlSeconds: number,
      options?: { MAXLEN?: number },
    ) => {
      const pairs = Object.entries(entry).flat();
      const tx = raw.multi();
      if (options?.MAXLEN === undefined) {
        tx.xadd(key, id, ...pairs);
      } else {
        tx.xadd(key, 'MAXLEN', '~', options.MAXLEN, id, ...pairs);
      }
      return tx.expire(key, ttlSeconds).exec();
    },
    xLen: (key: NamespacedKey) => raw.xlen(key),
    xRange: (key: NamespacedKey, start: string, end: string) =>
      raw.xrange(key, start, end),
    xRevRange: (
      key: NamespacedKey,
      end: string,
      start: string,
      options?: { COUNT?: number },
    ) =>
      options?.COUNT === undefined
        ? raw.xrevrange(key, end, start)
        : raw.xrevrange(key, end, start, 'COUNT', options.COUNT),
    publish: (channel: NamespacedKey, message: string) =>
      raw.publish(channel, message),
    subscribe: (channel: NamespacedKey, listener: MessageListener) => {
      const handler = (ch: string, msg: string) => {
        if (ch === channel) listener(msg, ch);
      };
      channelHandlers.set(channel, handler);
      raw.on('message', handler);
      return raw.subscribe(channel);
    },
    pSubscribe: (pattern: NamespacedKey, listener: PMessageListener) => {
      const handler = (pat: string, ch: string, msg: string) => {
        listener(msg, ch, pat);
      };
      patternHandlers.set(pattern, handler);
      raw.on('pmessage', handler);
      return raw.psubscribe(pattern);
    },
    unsubscribe: (channel: NamespacedKey) => {
      const handler = channelHandlers.get(channel);
      if (handler) {
        raw.off('message', handler);
        channelHandlers.delete(channel);
      }
      return raw.unsubscribe(channel);
    },
    pUnsubscribe: (pattern: NamespacedKey) => {
      const handler = patternHandlers.get(pattern);
      if (handler) {
        raw.off('pmessage', handler);
        patternHandlers.delete(pattern);
      }
      return raw.punsubscribe(pattern);
    },
    get isOpen() {
      return isActiveStatus(raw.status);
    },
    // No-op when already connecting/connected — ioredis throws if connect() is
    // called in those states (unlike node-redis which silently ignores it).
    connect: () => {
      const status = raw.status;
      if (status === 'wait' || status === 'close') return raw.connect();
      return Promise.resolve();
    },
    flushDb: () => raw.flushdb(),
    ping: () => raw.ping(),
    quit: () => raw.quit(),
  };
};

const rawRedis = new Redis(env.REDIS_URL, redisOptions);
const rawRedisPub = rawRedis.duplicate();
const rawRedisSub = rawRedis.duplicate();

const attachErrorHandler = (label: string, client: Redis) => {
  client.on('error', (error) => {
    logger.error({ err: error, label }, 'Redis client error');
  });
};

attachErrorHandler('redis', rawRedis);
attachErrorHandler('redisPub', rawRedisPub);
attachErrorHandler('redisSub', rawRedisSub);

// eslint-disable-next-line no-restricted-properties
if (process.env.IS_NEXT_BUILD !== 'true') {
  void rawRedis.connect().catch((error) => {
    logger.error({ err: error }, 'Failed to connect to Redis');
  });
  void rawRedisPub.connect().catch((error) => {
    logger.error({ err: error }, 'Failed to connect to Redis');
  });
  void rawRedisSub.connect().catch((error) => {
    logger.error({ err: error }, 'Failed to connect to Redis');
  });
}

export const redis = namespaced(rawRedis);
export const redisPub = namespaced(rawRedisPub);
export const redisSub = namespaced(rawRedisSub);
