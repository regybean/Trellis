export const name = 'notifications';

export { NotificationsProvider } from './notifications-provider';
export { defaultToastRenderer } from './default-renderer';
export { dispatchNotification } from './dispatch';
export type { NotificationRenderer, NotificationRenderers } from './dispatch';
export type { Notification } from './api/schemas/notification-schema';
