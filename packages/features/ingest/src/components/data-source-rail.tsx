'use client';

import { useRef, useState } from 'react';
import { revalidateLogic, useForm } from '@tanstack/react-form';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { z } from 'zod';

import { Button, cn, firstErrorMessage, Input } from '@acme/ui';

import type { DataSourceSummary } from '../hooks/use-documents-page';
import { dataSourceNameSchema } from '../lib/data-source-validation';

export function DataSourceRail({
  sources,
  selectedId,
  onSelect,
  totalDocumentCount,
  maxDataSourcesPerUser,
  atCap,
  onCreate,
  isCreating,
  onDelete,
}: {
  sources: DataSourceSummary[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  totalDocumentCount: number;
  maxDataSourcesPerUser: number | undefined;
  atCap: boolean;
  onCreate: (name: string) => Promise<{ id: string } | undefined>;
  isCreating: boolean;
  onDelete: (source: DataSourceSummary) => void;
}) {
  const [isNaming, setIsNaming] = useState(false);
  const railRef = useRef<HTMLDivElement>(null);

  const form = useForm({
    defaultValues: { name: '' },
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: z.object({ name: dataSourceNameSchema(sources) }),
    },
    onSubmit: async ({ value, formApi }) => {
      const created = await onCreate(value.name.trim());
      setIsNaming(false);
      formApi.reset();
      if (created) onSelect(created.id);
    },
  });

  const closeNaming = () => {
    setIsNaming(false);
    form.reset();
  };

  const commit = () => {
    // A commit arriving while one is in flight is not a second commit, it is
    // the same one arriving twice. `disabled={isCreating}` lands on the input
    // the instant the mutation starts, and a browser blurs a focused element
    // the moment it becomes disabled — so Enter is immediately followed by a
    // `blur` with no `relatedTarget`, which reads as a finish and commits the
    // draft again. The second create carries the same name under a freshly
    // minted id, so the unique index rejects it: the user sees a raw SQL error
    // for a Source that was in fact created. jsdom does not implement that
    // blur, which is why the regression test dispatches it explicitly.
    if (form.state.isSubmitting) return;

    if (form.state.values.name.trim().length === 0) {
      closeNaming();
      return;
    }
    void form.handleSubmit();
  };

  return (
    <div ref={railRef} className="w-60 shrink-0 space-y-1">
      <div className="mb-2 flex items-baseline justify-between px-2">
        <h2 className="text-sm font-semibold">Data sources</h2>
        <span className="text-muted-foreground text-xs tabular-nums">
          {maxDataSourcesPerUser === undefined
            ? sources.length
            : `${sources.length}/${maxDataSourcesPerUser}`}
        </span>
      </div>

      <RailRow
        label="All documents"
        count={totalDocumentCount}
        isSelected={selectedId === null}
        onSelect={() => onSelect(null)}
      />

      {sources.map((source) => (
        <RailRow
          key={source.id}
          label={source.name}
          count={source.documentCount}
          isBusy={source.hasUploadInFlight}
          isSelected={selectedId === source.id}
          onSelect={() => onSelect(source.id)}
          onDelete={() => onDelete(source)}
        />
      ))}

      {isNaming ? (
        <div className="px-2 py-1">
          <form.Field name="name">
            {(field) => {
              const error = firstErrorMessage(field.state.meta.errors);
              return (
                <>
                  <Input
                    autoFocus
                    aria-label="New data source name"
                    placeholder="e.g. Work notes"
                    value={field.state.value}
                    disabled={isCreating}
                    onChange={(evt) => field.handleChange(evt.target.value)}
                    onKeyDown={(evt) => {
                      if (evt.key === 'Enter') commit();
                      if (evt.key === 'Escape') closeNaming();
                    }}
                    onBlur={(evt) => {
                      field.handleBlur();
                      const movedTo = evt.relatedTarget;
                      if (
                        movedTo instanceof Node &&
                        railRef.current?.contains(movedTo)
                      ) {
                        return;
                      }
                      commit();
                    }}
                    className="h-8"
                  />
                  {error && (
                    <p role="alert" className="text-destructive mt-1 text-xs">
                      {error}
                    </p>
                  )}
                </>
              );
            }}
          </form.Field>
        </div>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          disabled={atCap}
          onClick={() => setIsNaming(true)}
          className="text-muted-foreground w-full justify-start gap-2"
        >
          <Plus className="h-4 w-4" />
          New data source
        </Button>
      )}
    </div>
  );
}

function RailRow({
  label,
  count,
  isBusy,
  isSelected,
  onSelect,
  onDelete,
}: {
  label: string;
  count: number;
  isBusy?: boolean;
  isSelected: boolean;
  onSelect: () => void;
  onDelete?: () => void;
}) {
  return (
    <div
      className={cn(
        'group flex items-center gap-1 rounded-md pr-1',
        isSelected ? 'bg-accent' : 'hover:bg-accent/50',
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-current={isSelected ? 'true' : undefined}
        className="flex min-w-0 flex-1 items-center justify-between gap-2 px-2 py-1.5 text-left text-sm"
      >
        <span className="truncate">{label}</span>
        {isBusy ? (
          <>
            <Loader2 className="text-muted-foreground h-3.5 w-3.5 shrink-0 animate-spin" />
            <span className="sr-only">Upload in progress</span>
          </>
        ) : (
          <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
            {count}
          </span>
        )}
      </button>
      {onDelete && (
        <Button
          variant="ghost"
          size="sm"
          onClick={onDelete}
          className="h-6 w-6 p-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span className="sr-only">Delete data source {label}</span>
        </Button>
      )}
    </div>
  );
}
