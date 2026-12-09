import { z } from 'zod';

import {
  dataSourceNameSchema,
  headroomMessage,
} from './data-source-validation';

export const CREATE_DATA_SOURCE_OPTION = '__create__';

export type UploadDestinationMode = 'inherited' | 'pick' | 'create';

export function uploadDestinationMode({
  inheritsDestination,
  hasSources,
  dataSourceId,
}: {
  inheritsDestination: boolean;
  hasSources: boolean;
  dataSourceId: string;
}): UploadDestinationMode {
  if (inheritsDestination) return 'inherited';
  if (!hasSources || dataSourceId === CREATE_DATA_SOURCE_OPTION) {
    return 'create';
  }
  return 'pick';
}

export function uploadSlots({
  mode,
  destinationId,
  dataSourceId,
  headroom,
  maxDocumentsPerDataSource,
}: {
  mode: UploadDestinationMode;
  destinationId: string | undefined;
  dataSourceId: string;
  headroom: (dataSourceId: string) => number | undefined;
  maxDocumentsPerDataSource: number | undefined;
}) {
  if (mode === 'create') return maxDocumentsPerDataSource;
  const id = mode === 'inherited' ? destinationId : dataSourceId;
  if (!id) return;
  return headroom(id);
}

export function uploadDocumentsSchema({
  inheritsDestination,
  destinationId,
  sources,
  headroom,
  maxDocumentsPerDataSource,
}: {
  inheritsDestination: boolean;
  destinationId: string | undefined;
  sources: readonly { name: string }[];
  headroom: (dataSourceId: string) => number | undefined;
  maxDocumentsPerDataSource: number | undefined;
}) {
  return z
    .object({
      files: z
        .array(z.instanceof(File))
        .min(1, 'Choose at least one file to upload.'),
      dataSourceId: z.string(),
      name: z.string(),
    })
    .superRefine((value, ctx) => {
      const mode = uploadDestinationMode({
        inheritsDestination,
        hasSources: sources.length > 0,
        dataSourceId: value.dataSourceId,
      });

      if (mode === 'pick' && value.dataSourceId.length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['dataSourceId'],
          message: 'Choose a data source.',
        });
      }

      if (mode === 'create') {
        const named = dataSourceNameSchema(sources).safeParse(value.name);
        for (const issue of named.error?.issues ?? []) {
          ctx.addIssue({
            code: 'custom',
            path: ['name'],
            message: issue.message,
          });
        }
      }

      const slots = uploadSlots({
        mode,
        destinationId,
        dataSourceId: value.dataSourceId,
        headroom,
        maxDocumentsPerDataSource,
      });
      if (slots !== undefined && value.files.length > slots) {
        ctx.addIssue({
          code: 'custom',
          path: ['files'],
          message: headroomMessage(slots),
        });
      }
    });
}
