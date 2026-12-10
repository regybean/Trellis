'use client';

import type { ReactNode } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { CreditCard, Monitor, Moon, Shield, Sun } from 'lucide-react';

import {
  NavCreditBalance,
  NavUserSubscription,
  useBillingConfig,
} from '@acme/billing';
import {
  Button,
  cn,
  DropdownMenuItem,
  DropdownMenuSeparator,
  StripeIcon,
  UserButton,
  useTheme,
} from '@acme/ui';

import { authClient } from '~/lib/auth-client';

interface NavItem {
  title: string;
  href: string;
}

const navItems: NavItem[] = [
  { title: 'Chat', href: '/chat-assistant' },
  { title: 'Documents', href: '/documents' },
  { title: 'Pricing', href: '/pricing' },
];

// ADR 0011
export function EditorialShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname.startsWith(href);

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <header className="bg-background sticky top-0 z-40">
        <div className="border-border text-muted-foreground flex items-center justify-between border-b px-6 py-1.5 font-mono text-[10px] tracking-[0.22em] uppercase">
          <span>Retrieval &middot; Augmented &middot; Generation</span>
          <span className="hidden sm:inline">
            Est. MMXXVI &mdash; The Knowledge Desk
          </span>
        </div>

        <div className="border-border flex items-end justify-between gap-6 border-b-[3px] border-double px-6 pt-4 pb-3">
          <Link href="/" className="flex flex-col leading-none">
            <span className="text-foreground font-serif text-4xl font-semibold tracking-tight sm:text-5xl">
              Acme
            </span>
            <span className="text-muted-foreground mt-1 font-serif text-sm italic">
              a retrieval-augmented reader
            </span>
          </Link>

          <div className="flex items-center gap-6 pb-1">
            <nav className="hidden items-center gap-7 md:flex">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'relative font-sans text-xs tracking-[0.18em] uppercase transition-colors',
                    isActive(item.href)
                      ? 'text-primary'
                      : 'text-foreground hover:text-primary',
                  )}
                >
                  {item.title}
                  {isActive(item.href) && (
                    <span className="bg-primary absolute -bottom-1 left-0 h-px w-full" />
                  )}
                </Link>
              ))}
            </nav>

            <AuthControls />
          </div>
        </div>

        <nav className="border-border flex items-center gap-5 overflow-x-auto border-b px-6 py-2 md:hidden">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'font-sans text-xs tracking-[0.18em] whitespace-nowrap uppercase',
                isActive(item.href) ? 'text-primary' : 'text-muted-foreground',
              )}
            >
              {item.title}
            </Link>
          ))}
        </nav>
      </header>

      <main className="min-h-0 flex-1 overflow-hidden">{children}</main>

      <footer className="border-border text-muted-foreground mt-auto border-t px-6 py-4 font-mono text-[10px] tracking-[0.18em] uppercase">
        &copy; MMXXVI Acme &mdash; set in Fraunces &amp; Hanken Grotesk
      </footer>
    </div>
  );
}

function AuthControls() {
  const { data: session, isPending } = authClient.useSession();
  const router = useRouter();
  const [subscriptionModalOpen, setSubscriptionModalOpen] = useState(false);
  const billing = useBillingConfig();
  const { theme, setTheme } = useTheme();

  if (isPending) return null;

  if (!session) {
    return (
      <Button
        asChild
        size="sm"
        className="rounded-none font-sans text-xs tracking-[0.18em] uppercase"
      >
        <Link href="/sign-in">Sign in</Link>
      </Button>
    );
  }

  const handleSignOut = async () => {
    try {
      await authClient.signOut();
    } finally {
      router.refresh();
    }
  };

  const isAdmin = session.user.role === 'admin';

  const themeCycle = {
    light: { label: 'Light', next: 'dark', Icon: Sun },
    dark: { label: 'Dark', next: 'system', Icon: Moon },
    system: { label: 'System', next: 'light', Icon: Monitor },
  } as const;
  const current =
    themeCycle[theme === 'dark' || theme === 'light' ? theme : 'system'];

  return (
    <>
      <UserButton
        user={{
          name: session.user.name,
          email: session.user.email,
          imageUrl: session.user.image,
        }}
        onSignOut={() => void handleSignOut()}
        menuItems={
          <>
            <NavCreditBalance />
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setSubscriptionModalOpen(true)}>
              <CreditCard />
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
            <DropdownMenuItem onSelect={() => setTheme(current.next)}>
              <current.Icon />
              Theme: {current.label}
            </DropdownMenuItem>
            {isAdmin && (
              <DropdownMenuItem onSelect={() => router.push('/admin')}>
                <Shield />
                Admin
              </DropdownMenuItem>
            )}
          </>
        }
      />

      <NavUserSubscription
        isOpen={subscriptionModalOpen}
        onOpenChange={setSubscriptionModalOpen}
      />
    </>
  );
}
