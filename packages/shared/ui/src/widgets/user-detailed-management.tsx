'use client';

import type { ReactNode } from 'react';
import {
  BadgeCheck,
  Mail,
  MoreHorizontal,
  Shield,
  User,
  UserIcon,
  Users,
} from 'lucide-react';

import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';

export type UserManagementRole = 'user' | 'admin';

/**
 * A user as the admin widgets render it — Better Auth's own user row, minus the
 * columns these widgets don't show.
 *
 * `role` is optional because it is a nullable free-text column that Better Auth
 * omits from `getSession`'s static type; an absent value reads as the default,
 * `user`. Narrowing that column to this union is `@acme/auth`'s job — this
 * package states the union it renders and does not parse.
 */
export interface UserManagementUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  createdAt: Date;
  role?: UserManagementRole;
}

interface UserDetailedManagementProps {
  user: UserManagementUser;
  /**
   * The return type admits a promise because an app may need to await its own
   * follow-up work (TanStack Start invalidates the router after the mutation);
   * this widget neither awaits nor renders anything from it.
   */
  setRole: (input: {
    userId: string;
    role: UserManagementRole;
  }) => void | Promise<void>;
  billingPanels?: ReactNode;
}

const getRoleBadgeVariant = (role: UserManagementRole) =>
  role === 'admin' ? 'default' : 'secondary';

const getRoleIcon = (role: UserManagementRole) =>
  role === 'admin' ? (
    <Shield className="text-foreground h-3 w-3" />
  ) : (
    <UserIcon className="text-foreground h-3 w-3" />
  );

export const getUserInitials = (user: UserManagementUser): string => {
  const source = user.name.trim() || (user.email.split('@')[0] ?? '');
  return source.slice(0, 2).toUpperCase();
};

export function UserDetailedManagement({
  user,
  setRole,
  billingPanels,
}: UserDetailedManagementProps) {
  const userRole = user.role ?? 'user';

  return (
    <div className="space-y-6">
      <Card className="border-border shadow-xs">
        <CardHeader>
          <CardTitle className="text-foreground flex items-center">
            <User className="text-accent-foreground mr-2 h-5 w-5" />
            User Details
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center space-x-4">
            <Avatar className="h-16 w-16">
              <AvatarImage src={user.image ?? undefined} alt={user.name} />
              <AvatarFallback className="bg-primary text-on-primary text-lg">
                {getUserInitials(user)}
              </AvatarFallback>
            </Avatar>

            <div className="space-y-2">
              <h3 className="text-foreground text-lg font-medium">
                {user.name}
              </h3>
              <div className="flex items-center space-x-2">
                <Mail className="text-muted-foreground h-4 w-4" />
                <span className="text-foreground text-sm">{user.email}</span>
                <Badge
                  variant={user.emailVerified ? 'default' : 'secondary'}
                  className="flex items-center space-x-1"
                >
                  <BadgeCheck className="text-foreground h-3 w-3" />
                  <span className="text-foreground">
                    {user.emailVerified ? 'Verified' : 'Unverified'}
                  </span>
                </Badge>
              </div>
              <p className="text-muted-foreground text-sm">
                User ID: {user.id}
              </p>
              <p className="text-muted-foreground text-sm">
                Created: {user.createdAt.toLocaleDateString()}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-border shadow-xs">
          <CardHeader>
            <CardTitle className="text-foreground flex items-center">
              <Users className="text-accent-foreground mr-2 h-5 w-5" />
              Role Management
            </CardTitle>
            <div className="text-muted-foreground text-sm">
              User: {user.email} (ID: {user.id})
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <Badge
                  variant={getRoleBadgeVariant(userRole)}
                  className="flex items-center space-x-1"
                >
                  {getRoleIcon(userRole)}
                  <span className="text-foreground capitalize">{userRole}</span>
                </Badge>
                <span className="text-muted-foreground text-sm">
                  Current Role
                </span>
              </div>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    className="text-muted-foreground hover:bg-accent hover:text-foreground h-8 w-8 p-0"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                    <span className="sr-only">Open menu</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="border-border bg-background w-48 shadow-lg"
                  sideOffset={5}
                >
                  <DropdownMenuItem
                    disabled={userRole === 'admin'}
                    onSelect={() => setRole({ userId: user.id, role: 'admin' })}
                    className="text-foreground flex cursor-pointer items-center space-x-2"
                  >
                    <Shield className="h-4 w-4" />
                    <span>Make Admin</span>
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    disabled={userRole === 'user'}
                    onSelect={() => setRole({ userId: user.id, role: 'user' })}
                    className="text-foreground flex cursor-pointer items-center space-x-2"
                  >
                    <UserIcon className="h-4 w-4" />
                    <span>Make User</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </CardContent>
        </Card>

        {billingPanels}
      </div>
    </div>
  );
}
