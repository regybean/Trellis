'use client';

import { BotMessageSquare } from 'lucide-react';

interface EmptyStateProps {
  title: string;
  description: string;
}

export function EmptyState({ title, description }: EmptyStateProps) {
  return (
    <div
      className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center"
      data-testid="chat-empty-state"
    >
      <BotMessageSquare className="text-muted-foreground h-12 w-12" />
      <h2 className="text-2xl font-semibold">{title}</h2>
      <p className="text-muted-foreground">{description}</p>
    </div>
  );
}

export default EmptyState;
