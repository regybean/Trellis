import type { StreamCodec, StreamEntry } from '@acme/redis';
import { createDurableStream, HEAD_CURSOR } from '@acme/redis';

import type { Notification } from '../schemas/notification-schema';
import { env } from '../../env';
import { notificationKey } from '../notification-keys';
import { notificationSchema } from '../schemas/notification-schema';

const codec: StreamCodec<Notification> = {
  encode: (notification) => ({ payload: JSON.stringify(notification) }),
  decode: (fields) => {
    const payload = fields.payload;
    if (payload === undefined) {
      throw new Error(
        'notification stream entry is missing its `payload` field',
      );
    }
    return notificationSchema.parse(JSON.parse(payload));
  },
};

export const decodeNotification = codec.decode;

export const notificationStream = (userId: string) =>
  createDurableStream<Notification>({
    key: notificationKey(userId),
    ttlSeconds: env.NOTIFICATION_TTL,
    codec,
  });

export type NotificationEntry = StreamEntry<Notification>;

// See packages/shared/notifications/docs/adr/0001-notifications-seam.md
export async function tailNotifications(
  userId: string,
  lastEventId: string | null,
  signal?: AbortSignal,
) {
  const stream = notificationStream(userId);
  const seed = lastEventId ?? (await stream.lastId()) ?? HEAD_CURSOR;
  return stream.tail(seed, {
    pollMinMs: env.POLL_MIN_MS,
    pollMaxMs: env.POLL_MAX_MS,
    signal,
  });
}
