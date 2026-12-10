'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight, Database } from 'lucide-react';

import { cn } from '@acme/ui';

import type { RecordedSources } from '../api/schemas/message-source-schema';

// See ../../docs/adr/0007-message-actions-render-slot.md
export function MessageSources({ sources }: { sources: RecordedSources }) {
  const [isExpanded, setIsExpanded] = useState(false);

  if (sources.length === 0) return null;

  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        aria-expanded={isExpanded}
        data-testid="message-sources-trigger"
        className={cn(
          'text-muted-foreground hover:text-foreground flex items-center gap-1 text-xs transition-opacity',
          isExpanded
            ? 'opacity-100'
            : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
        )}
      >
        <Database className="h-3 w-3" />
        <span>
          {sources.length} source{sources.length === 1 ? '' : 's'} included
        </span>
        {isExpanded ? (
          <ChevronDown className="h-3 w-3" />
        ) : (
          <ChevronRight className="h-3 w-3" />
        )}
      </button>

      {isExpanded && (
        <ul
          data-testid="message-sources-list"
          className="text-muted-foreground mt-1 list-inside list-disc space-y-0.5 text-xs"
        >
          {sources.map((source) => (
            <li key={source.id} className="truncate">
              {source.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
