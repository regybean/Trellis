'use client';

import { Database } from 'lucide-react';

import { Button, Tooltip, TooltipContent, TooltipTrigger } from '@acme/ui';

import type { RecordedSources } from '../api/schemas/message-source-schema';

export function SourcePickerButton({
  selected,
  isEmptyScope,
  isPanelOpen,
  onTogglePanel,
}: {
  selected: RecordedSources;
  isEmptyScope: boolean;
  isPanelOpen: boolean;
  onTogglePanel: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="outline"
          onClick={onTogglePanel}
          aria-label="Data sources"
          aria-expanded={isPanelOpen}
          data-testid="source-picker-button"
          className="relative shrink-0"
        >
          <Database className="h-4 w-4" />
          {isEmptyScope && (
            <span
              aria-hidden="true"
              data-testid="source-empty-pip"
              className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-amber-500"
            />
          )}
        </Button>
      </TooltipTrigger>

      <TooltipContent side="top" align="start" className="max-w-56">
        <p className="text-muted-foreground text-[10px] font-semibold tracking-wide uppercase">
          Data sources
        </p>

        {isEmptyScope ? (
          <p className="mt-1 text-amber-600 dark:text-amber-400">
            No sources selected
          </p>
        ) : (
          <ul className="mt-1 list-inside list-disc space-y-0.5">
            {selected.map((source) => (
              <li key={source.id} className="truncate">
                {source.name}
              </li>
            ))}
          </ul>
        )}

        <p className="text-muted-foreground mt-1.5 text-[10px]">
          Click to edit
        </p>
      </TooltipContent>
    </Tooltip>
  );
}
