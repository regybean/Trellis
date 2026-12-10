import { toast } from 'react-toastify';

import type { Notification } from './api/schemas/notification-schema';

const LEVEL_TO_TOAST = {
  info: toast.info,
  success: toast.success,
  error: toast.error,
} as const;

// See packages/shared/notifications/docs/adr/0001-notifications-seam.md
export function defaultToastRenderer(n: Notification) {
  LEVEL_TO_TOAST[n.level](n.message, { toastId: n.id });
}
