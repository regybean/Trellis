import { pgSchema } from 'drizzle-orm/pg-core';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';

import { env } from '../../env';

// See ../../../docs/adr/0005-folder-storage-split.md

export const chatSchema = pgSchema(env.NEXT_PUBLIC_WEBAPP);

export const chatFolder = chatSchema.table('chat_folder', (t) => ({
  id: t.uuid('id').primaryKey().defaultRandom(),
  userId: t.text('user_id').notNull(),
  name: t.text('name').notNull(),
  createdAt: t
    .timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
}));

export const selectFolderSchema = createSelectSchema(chatFolder, {
  id: z.uuid(),
  userId: z.string(),
  name: z.string(),
  createdAt: z.coerce.date(),
});
export type SelectFolder = z.infer<typeof selectFolderSchema>;

export const CreateFolderRequest = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1, 'Required').max(50, 'Too long'),
});

export const DeleteFolderRequest = z.object({ id: z.uuid() });

export const SetFolderRequest = z.object({
  sessionId: z.uuid(),
  folderId: z.uuid().nullable(),
});
