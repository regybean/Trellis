import { z } from 'zod';

// See packages/shared/notifications/docs/adr/0001-notifications-seam.md

export const notificationLevelSchema = z.enum(['info', 'success', 'error']);
export type NotificationLevel = z.infer<typeof notificationLevelSchema>;

export const notificationSchema = z.object({
  id: z.string(),
  kind: z.string(),
  level: notificationLevelSchema,
  message: z.string(),
  createdAt: z.string(),
  data: z.record(z.string(), z.unknown()).optional(),
});
export type Notification = z.infer<typeof notificationSchema>;

export const publishInputSchema = notificationSchema.omit({
  id: true,
  createdAt: true,
});
export type PublishInput = z.infer<typeof publishInputSchema>;
