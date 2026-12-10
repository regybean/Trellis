'use client';

import { useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';

import { Button, Checkbox, cn, Input, Skeleton } from '@acme/ui';

import type { RecordedSource } from '../api/schemas/message-source-schema';
import type { SourceRow } from '../hooks/use-source-selection';

export function SourcePanel({
  sources,
  isSelected,
  selectedCount,
  isEmptyScope,
  hasNoSources,
  isLoading,
  isTurnInFlight,
  onToggle,
  onSelectAll,
  onClear,
  onCreate,
  isCreating,
  documentsPath,
  onClose,
}: {
  sources: SourceRow[];
  isSelected: (id: string) => boolean;
  selectedCount: number;
  isEmptyScope: boolean;
  hasNoSources: boolean;
  isLoading: boolean;
  isTurnInFlight: boolean;
  onToggle: (source: RecordedSource) => void;
  onSelectAll: () => void;
  onClear: () => void;
  onCreate: (name: string) => Promise<unknown>;
  isCreating: boolean;
  documentsPath: string;
  onClose: () => void;
}) {
  return (
    <aside
      className="bg-background flex w-64 shrink-0 flex-col border-l"
      aria-label="Data sources"
      data-testid="source-panel"
    >
      <PanelHeader
        selectedCount={selectedCount}
        total={sources.length}
        isEmptyScope={isEmptyScope}
        isTurnInFlight={isTurnInFlight}
        onClose={onClose}
      />

      {hasNoSources ? (
        <NoSourcesYet documentsPath={documentsPath} />
      ) : (
        <SourceChooser
          sources={sources}
          isSelected={isSelected}
          isLoading={isLoading}
          onToggle={onToggle}
          onSelectAll={onSelectAll}
          onClear={onClear}
          onCreate={onCreate}
          isCreating={isCreating}
        />
      )}
    </aside>
  );
}

function PanelHeader({
  selectedCount,
  total,
  isEmptyScope,
  isTurnInFlight,
  onClose,
}: {
  selectedCount: number;
  total: number;
  isEmptyScope: boolean;
  isTurnInFlight: boolean;
  onClose: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-2 border-b p-3">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold">Data sources</h2>

        <p
          className={cn(
            'mt-0.5 text-xs tabular-nums',
            isEmptyScope
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-muted-foreground',
          )}
          data-testid="source-panel-scope"
        >
          {isEmptyScope
            ? 'No sources selected'
            : `${selectedCount} of ${total} selected`}
        </p>

        {isTurnInFlight && (
          <p className="text-muted-foreground mt-1 text-[11px] italic">
            applies from your next message
          </p>
        )}
      </div>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onClose}
        aria-label="Close data sources"
        className="h-6 w-6 shrink-0 p-0"
      >
        <X className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

function SourceChooser({
  sources,
  isSelected,
  isLoading,
  onToggle,
  onSelectAll,
  onClear,
  onCreate,
  isCreating,
}: {
  sources: SourceRow[];
  isSelected: (id: string) => boolean;
  isLoading: boolean;
  onToggle: (source: RecordedSource) => void;
  onSelectAll: () => void;
  onClear: () => void;
  onCreate: (name: string) => Promise<unknown>;
  isCreating: boolean;
}) {
  const [filter, setFilter] = useState('');

  const needle = filter.trim().toLowerCase();
  const visible = needle
    ? sources.filter((source) => source.name.toLowerCase().includes(needle))
    : sources;

  return (
    <>
      <div className="p-3 pb-2">
        <Input
          value={filter}
          onChange={(evt) => setFilter(evt.target.value)}
          placeholder="Filter by name"
          aria-label="Filter data sources by name"
          className="h-8"
          data-testid="source-filter"
        />
      </div>

      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2">
        {isLoading && (
          <div className="space-y-2 px-1 py-1">
            <Skeleton className="h-6 w-full" />
            <Skeleton className="h-6 w-5/6" />
          </div>
        )}

        {visible.map((source) => (
          <SourceCheckboxRow
            key={source.id}
            source={source}
            isSelected={isSelected(source.id)}
            onToggle={() => onToggle({ id: source.id, name: source.name })}
          />
        ))}

        {!isLoading && visible.length === 0 && (
          <p className="text-muted-foreground px-2 py-3 text-xs">
            No data source matches &ldquo;{filter.trim()}&rdquo;.
          </p>
        )}
      </div>

      <div className="space-y-1 border-t p-2">
        <div className="flex gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onSelectAll}
            className="text-muted-foreground flex-1 text-xs"
          >
            Select all
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClear}
            className="text-muted-foreground flex-1 text-xs"
          >
            Clear
          </Button>
        </div>

        <InlineCreateRow onCreate={onCreate} isCreating={isCreating} />
      </div>
    </>
  );
}

function NoSourcesYet({ documentsPath }: { documentsPath: string }) {
  return (
    <div className="flex flex-1 flex-col justify-center gap-3 p-4 text-center">
      <p className="text-muted-foreground text-xs">
        You have no data sources yet. Answers will not use your documents.
      </p>
      <Button asChild variant="outline" size="sm">
        <a href={documentsPath}>Upload documents</a>
      </Button>
    </div>
  );
}

function SourceCheckboxRow({
  source,
  isSelected,
  onToggle,
}: {
  source: SourceRow;
  isSelected: boolean;
  onToggle: () => void;
}) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm',
        isSelected ? 'bg-accent/60' : 'hover:bg-accent/40',
      )}
    >
      <Checkbox checked={isSelected} onCheckedChange={onToggle} />
      <span className="min-w-0 flex-1 truncate">{source.name}</span>

      {source.documentCount !== undefined && (
        <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
          {source.documentCount}
        </span>
      )}
    </label>
  );
}

function InlineCreateRow({
  onCreate,
  isCreating,
}: {
  onCreate: (name: string) => Promise<unknown>;
  isCreating: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);

  const close = () => setDraft(null);

  const commit = () => {
    const name = draft?.trim() ?? '';
    if (name.length === 0) {
      close();
      return;
    }
    close();
    void onCreate(name);
  };

  if (draft === null) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setDraft('')}
        disabled={isCreating}
        className="text-muted-foreground w-full justify-start gap-2 text-xs"
        data-testid="source-create-open"
      >
        <Plus className="h-3.5 w-3.5" />
        New data source
      </Button>
    );
  }

  return (
    <div ref={rowRef} className="px-1">
      <Input
        autoFocus
        value={draft}
        disabled={isCreating}
        aria-label="New data source name"
        placeholder="e.g. Work notes"
        onChange={(evt) => setDraft(evt.target.value)}
        onKeyDown={(evt) => {
          if (evt.key === 'Enter') commit();
          if (evt.key === 'Escape') close();
        }}
        onBlur={(evt) => {
          const movedTo = evt.relatedTarget;
          if (movedTo instanceof Node && rowRef.current?.contains(movedTo)) {
            return;
          }
          commit();
        }}
        className="h-8"
        data-testid="source-create-input"
      />
    </div>
  );
}
