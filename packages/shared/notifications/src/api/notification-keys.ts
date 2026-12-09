import { nsKey } from '@acme/redis';

// See packages/shared/notifications/docs/adr/0001-notifications-seam.md
export const notificationKey = (userId: string) =>
  nsKey('notifications', userId);
