import { sql } from 'drizzle-orm';
import { uniqueIndex } from 'drizzle-orm/pg-core';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';

import { ragSchema } from './documents-schema';

export const dataSource = ragSchema.table(
  'data_source',
  (t) => ({
    id: t.uuid('id').primaryKey(),
    ownerId: t.text('owner_id').notNull(),
    name: t.text('name').notNull(),
    createdAt: t
      .timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: t
      .timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  }),
  (t) => [
    uniqueIndex('data_source_owner_name_unique').on(
      t.ownerId,
      sql`lower(${t.name})`,
    ),
  ],
);

export const selectDataSourceSchema = createSelectSchema(dataSource, {
  id: z.uuid(),
  ownerId: z.string(),
  name: z.string(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});
export type SelectDataSource = z.infer<typeof selectDataSourceSchema>;

export const DataSourceName = z
  .string()
  .trim()
  .min(1, 'Required')
  .max(50, 'Too long');

export const MAX_SOURCE_SELECTION = 100;

export const SourceSelection = z
  .array(z.uuid())
  .max(MAX_SOURCE_SELECTION, 'Too many data sources selected')
  .default([]);

export type SourceSelection = z.infer<typeof SourceSelection>;

export const CreateDataSourceRequest = z.object({
  id: z.uuid(),
  name: DataSourceName,
});

export const RenameDataSourceRequest = z.object({
  id: z.uuid(),
  name: DataSourceName,
});

export const DeleteDataSourceRequest = z.object({ id: z.uuid() });
