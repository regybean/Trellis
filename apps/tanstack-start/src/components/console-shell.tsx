import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  FileText,
  MessageSquare,
  Shield,
  SquareTerminal,
  Tag,
} from 'lucide-react';

import type { UserButtonUser } from '@acme/ui';
import {
  NavCreditBalance,
  NavUserSubscription,
  useBillingConfig,
} from '@acme/billing';
import {
  Button,
  DropdownMenuItem,
  DropdownMenuSeparator,
  StripeIcon,
  UserButton,
} from '@acme/ui';

import { authClient } from '../lib/auth-client';
import { StatusBar } from './status-bar';

const ProfileIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 512 512"
    fill="currentColor"
  >
    <path d="M399 384.2C376.9 345.8 335.4 320 288 320H224c-47.4 0-88.9 25.8-111 64.2c35.2 39.2 86.2 63.8 143 63.8s107.8-24.7 143-63.8zM0 256a256 256 0 1 1 512 0A256 256 0 1 1 0 256zm256 16a72 72 0 1 0 0-144 72 72 0 1 0 0 144z" />
  </svg>
);

interface NavItem {
  title: string;
  to: string;
  icon: LucideIcon;
}

const navItems: NavItem[] = [
  { title: 'Chat', to: '/chat-assistant/{-$sessionId}', icon: MessageSquare },
  { title: 'Documents', to: '/documents', icon: FileText },
  { title: 'Pricing', to: '/pricing', icon: Tag },
];

// ADR 0011
export function ConsoleShell({
  user,
  role,
  children,
}: {
  user: UserButtonUser | null;
  role: string | null;
  children: ReactNode;
}) {
  const [subscriptionModalOpen, setSubscriptionModalOpen] = useState(false);
  const navigate = useNavigate();
  // @acme/env ADR 0001
  const billing = useBillingConfig();

  const signOut = async () => {
    try {
      await authClient.signOut();
    } finally {
      await navigate({ to: '/', reloadDocument: true });
    }
  };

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

        <div className="border-border border-t p-3">
          {user ? (
            <UserButton
              user={user}
              onSignOut={() => void signOut()}
              menuItems={
                <>
                  <NavCreditBalance />
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => setSubscriptionModalOpen(true)}
                  >
                    <ProfileIcon />
                    View Subscription Details
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() =>
                      window.open(billing.STRIPE_MANAGE_BILLING_URL, '_blank')
                    }
                  >
                    <StripeIcon />
                    Manage Billing
                  </DropdownMenuItem>
                  {role === 'admin' && (
                    <DropdownMenuItem
                      onSelect={() => void navigate({ to: '/admin' })}
                    >
                      <Shield />
                      Admin
                    </DropdownMenuItem>
                  )}
                </>
              }
            />
          ) : (
            <Button asChild size="sm" className="w-full font-mono text-xs">
              <Link to="/sign-in">sign in</Link>
            </Button>
          )}
        </div>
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

      <NavUserSubscription
        isOpen={subscriptionModalOpen}
        onOpenChange={setSubscriptionModalOpen}
      />
    </div>
  );
}
