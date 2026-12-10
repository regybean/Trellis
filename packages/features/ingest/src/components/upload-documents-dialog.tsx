'use client';

import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { X } from 'lucide-react';

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  firstErrorMessage,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@acme/ui';

import type { DataSourceSummary } from '../hooks/use-documents-page';
import { useIngestUpload } from '../hooks/ingest-upload-context';
import {
  CREATE_DATA_SOURCE_OPTION,
  uploadDestinationMode,
  uploadDocumentsSchema,
  uploadSlots,
} from '../lib/upload-destination';
import { appendFiles, fileKey } from '../lib/upload-validation';

export function UploadDocumentsDialog({
  destination,
  sources,
  headroom,
  maxDocumentsPerDataSource,
  atSourceCap,
  onCreateDataSource,
  onUploaded,
  onClose,
}: {
  destination: DataSourceSummary | null;
  sources: DataSourceSummary[];
  headroom: (dataSourceId: string) => number | undefined;
  maxDocumentsPerDataSource: number | undefined;
  atSourceCap: boolean;
  onCreateDataSource: (name: string) => Promise<{ id: string } | undefined>;
  onUploaded: (dataSourceId: string) => void;
  onClose: () => void;
}) {
  const { upload, accept } = useIngestUpload();

  const inheritsDestination = destination !== null;
  const hasSources = sources.length > 0;
  const onlySource = sources.length === 1 ? sources[0] : undefined;

  const resolveDestination = async (value: {
    dataSourceId: string;
    name: string;
  }) => {
    if (destination) return destination.id;
    const submitted = uploadDestinationMode({
      inheritsDestination,
      hasSources,
      dataSourceId: value.dataSourceId,
    });
    if (submitted === 'create') {
      const created = await onCreateDataSource(value.name.trim());
      return created?.id;
    }
    return value.dataSourceId;
  };

  const form = useForm({
    defaultValues: {
      files: [] as File[],
      dataSourceId: inheritsDestination ? '' : (onlySource?.id ?? ''),
      name: '',
    },
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: uploadDocumentsSchema({
        inheritsDestination,
        destinationId: destination?.id,
        sources,
        headroom,
        maxDocumentsPerDataSource,
      }),
    },
    onSubmit: async ({ value }) => {
      const dataSourceId = await resolveDestination(value);
      if (!dataSourceId) return;

      onUploaded(dataSourceId);
      void upload(value.files, dataSourceId);
      onClose();
    },
  });

  const dataSourceId = useSelector(
    form.store,
    (state) => state.values.dataSourceId,
  );

  const mode = uploadDestinationMode({
    inheritsDestination,
    hasSources,
    dataSourceId,
  });
  const slots = uploadSlots({
    mode,
    destinationId: destination?.id,
    dataSourceId,
    headroom,
    maxDocumentsPerDataSource,
  });

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <form
          onSubmit={(evt) => {
            evt.preventDefault();
            void form.handleSubmit();
          }}
          noValidate
        >
          <DialogHeader>
            <DialogTitle>
              {destination
                ? `Upload to ${destination.name}`
                : 'Upload documents'}
            </DialogTitle>
            <DialogDescription>
              {destination
                ? 'PDF, DOCX and TXT files are indexed so the assistant can answer questions about them.'
                : 'Files land in exactly one data source. Choose where these go.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <form.Field name="files">
              {(field) => (
                <div className="space-y-1.5">
                  <Label htmlFor="documents-upload-input">Files</Label>
                  {/* Only the native control can open the picker, so it stays —
                      but it also renders its own trigger text and appends
                      "2 files" beside it, both in shadow DOM we can neither
                      restyle nor extend. So it goes sr-only, a label styled as a
                      button becomes the trigger with text that never changes,
                      and the batch is named below it where there is room. */}
                  <input
                    id="documents-upload-input"
                    type="file"
                    multiple
                    accept={accept}
                    className="sr-only"
                    onChange={(evt) => {
                      field.handleChange(
                        appendFiles(field.state.value, [
                          ...(evt.target.files ?? []),
                        ]),
                      );
                      // Clear the control, or a file removed from the list
                      // below cannot be re-picked: the native input fires no
                      // change when the same selection is chosen twice.
                      evt.target.value = '';
                    }}
                  />
                  <div className="flex flex-col items-start gap-2">
                    <Button asChild variant="outline" size="sm">
                      <label
                        htmlFor="documents-upload-input"
                        className="cursor-pointer"
                      >
                        Choose files
                      </label>
                    </Button>
                    <ChosenFiles
                      files={field.state.value}
                      onRemove={(file) =>
                        field.handleChange(
                          field.state.value.filter((each) => each !== file),
                        )
                      }
                    />
                  </div>
                  <FieldError errors={field.state.meta.errors} />
                </div>
              )}
            </form.Field>

            {mode !== 'inherited' && hasSources && (
              <form.Field name="dataSourceId">
                {(field) => (
                  <div className="space-y-1.5">
                    <Label htmlFor="upload-data-source">Data source</Label>
                    <Select
                      value={field.state.value}
                      onValueChange={(value) => field.handleChange(value)}
                    >
                      <SelectTrigger
                        id="upload-data-source"
                        aria-label="Data source"
                      >
                        <SelectValue placeholder="Select a data source" />
                      </SelectTrigger>
                      <SelectContent>
                        {sources.map((source) => (
                          <SelectItem key={source.id} value={source.id}>
                            {source.name}
                          </SelectItem>
                        ))}
                        <SelectItem
                          value={CREATE_DATA_SOURCE_OPTION}
                          disabled={atSourceCap}
                        >
                          ＋ New data source…
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <FieldError errors={field.state.meta.errors} />
                  </div>
                )}
              </form.Field>
            )}

            {mode === 'create' && (
              <form.Field name="name">
                {(field) => (
                  <div className="space-y-1.5">
                    <Label htmlFor="upload-new-data-source">
                      New data source
                    </Label>
                    <Input
                      id="upload-new-data-source"
                      aria-label="New data source name"
                      placeholder="e.g. Work notes"
                      value={field.state.value}
                      onChange={(evt) => field.handleChange(evt.target.value)}
                    />
                    <FieldError errors={field.state.meta.errors} />
                  </div>
                )}
              </form.Field>
            )}

            {mode !== 'create' && slots !== undefined && (
              <p className="text-muted-foreground text-xs">
                {slots} slot{slots === 1 ? '' : 's'} left
              </p>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Upload</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FieldError({ errors }: { errors: readonly unknown[] }) {
  const message = firstErrorMessage(errors);
  if (!message) return null;
  return (
    <p role="alert" className="text-destructive text-xs">
      {message}
    </p>
  );
}

function ChosenFiles({
  files,
  onRemove,
}: {
  files: File[];
  onRemove: (file: File) => void;
}) {
  if (files.length === 0) return null;
  return (
    <ul className="w-full space-y-0.5 text-xs">
      {files.map((file) => (
        <li key={fileKey(file)} className="flex items-center gap-1">
          <span className="text-muted-foreground truncate">{file.name}</span>
          <button
            type="button"
            aria-label={`Remove ${file.name}`}
            onClick={() => onRemove(file)}
            className="text-muted-foreground hover:text-foreground shrink-0"
          >
            <X className="size-3" />
          </button>
        </li>
      ))}
    </ul>
  );
}
