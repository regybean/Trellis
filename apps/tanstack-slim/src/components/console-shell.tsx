import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { FileText, MessageSquare, SquareTerminal } from 'lucide-react';

import { StatusBar } from './status-bar';

interface NavItem {
  title: string;
  to: string;
  icon: LucideIcon;
}

const navItems: NavItem[] = [
  { title: 'Chat', to: '/chat-assistant', icon: MessageSquare },
  { title: 'Documents', to: '/documents', icon: FileText },
];

// See docs/adr/0011-remove-compositions-layer.md
export function ConsoleShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-screen w-full overflow-hidden">
      <aside className="border-border bg-sidebar flex w-52 shrink-0 flex-col border-r">
        <Link
          to="/"
          className="border-border text-foreground flex h-12 items-center gap-2 border-b px-4 font-mono text-sm font-semibold"
        >
          <SquareTerminal className="text-primary h-5 w-5" />
          acme<span className="text-muted-foreground">/rag</span>
        </Link>

        <nav className="flex flex-1 flex-col gap-0.5 p-2">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="text-muted-foreground hover:bg-accent hover:text-accent-foreground flex items-center gap-2.5 rounded-sm px-3 py-2 font-mono text-[13px] transition-colors"
              activeProps={{
                className:
                  'bg-accent text-accent-foreground border-primary/40 border',
              }}
            >
              <item.icon className="h-4 w-4" />
              {item.title}
            </Link>
          ))}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-border bg-background/80 flex h-12 shrink-0 items-center gap-2 border-b px-4 backdrop-blur">
          <span className="text-muted-foreground font-mono text-xs">
            ~/acme-rag
          </span>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
        <StatusBar />
      </div>
    </div>
  );
}
