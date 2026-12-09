import 'server-only';

import { randomUUID } from 'node:crypto';

import type { PublishInput } from '../schemas/notification-schema';
import {
  notificationSchema,
  publishInputSchema,
} from '../schemas/notification-schema';
import { notificationStream } from './notification-stream';

// See packages/shared/notifications/docs/adr/0001-notifications-seam.md
export async function publish(userId: string, input: PublishInput) {
  const parsed = publishInputSchema.parse(input);
  const notification = notificationSchema.parse({
    ...parsed,
    id: randomUUID(),
    createdAt: new Date().toISOString(),
  });

  await notificationStream(userId).write(notification);
}
