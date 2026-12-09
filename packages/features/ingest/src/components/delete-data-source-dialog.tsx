'use client';

import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { z } from 'zod';

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from '@acme/ui';

import type { DataSourceSummary } from '../hooks/use-documents-page';

export function DeleteDataSourceDialog({
  source,
  onConfirm,
  onClose,
  isDeleting,
}: {
  source: DataSourceSummary;
  onConfirm: (id: string) => void;
  onClose: () => void;
  isDeleting: boolean;
}) {
  const matchesName = (typed: string) => typed.trim() === source.name;

  const form = useForm({
    defaultValues: { typed: '' },
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: z.object({
        typed: z.string().refine(matchesName, 'Type the name to confirm.'),
      }),
    },
    onSubmit: () => {
      onConfirm(source.id);
      onClose();
    },
  });

  const typed = useSelector(form.store, (state) => state.values.typed);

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
            <DialogTitle>Delete &ldquo;{source.name}&rdquo;?</DialogTitle>
            <DialogDescription>
              This deletes {source.documentCount}{' '}
              {source.documentCount === 1 ? 'document' : 'documents'} and
              everything indexed from them. The assistant will no longer be able
              to answer questions about this data source. This cannot be undone.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5 py-4">
            <Label htmlFor="confirm-data-source-name">
              Type {source.name} to confirm
            </Label>
            <form.Field name="typed">
              {(field) => (
                <Input
                  id="confirm-data-source-name"
                  aria-label="Confirm data source name"
                  value={field.state.value}
                  autoComplete="off"
                  onChange={(evt) => field.handleChange(evt.target.value)}
                />
              )}
            </form.Field>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={!matchesName(typed) || isDeleting}
            >
              Delete data source
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
