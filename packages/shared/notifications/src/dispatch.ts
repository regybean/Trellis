import type { Notification } from './api/schemas/notification-schema';
import { defaultToastRenderer } from './default-renderer';

export type NotificationRenderer = (n: Notification) => void;
export type NotificationRenderers = Record<string, NotificationRenderer>;

// See packages/shared/notifications/docs/adr/0001-notifications-seam.md
export function dispatchNotification(
  n: Notification,
  renderers: NotificationRenderers = {},
) {
  const render = renderers[n.kind] ?? defaultToastRenderer;
  render(n);
}
