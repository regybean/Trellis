import { createServerFn } from '@tanstack/react-start';
import { getRequestHeaders } from '@tanstack/react-start/server';
import { z } from 'zod';

import { toAdminUser } from '@acme/auth/server';

import { auth } from '~/lib/auth-server';

// @acme/auth ADR 0001

export const listUsers = createServerFn({ method: 'GET' })
  .validator(z.object({ search: z.string().optional() }))
  .handler(async ({ data }) => {
    const { users } = await auth.api.listUsers({
      query: data.search
        ? {
            searchValue: data.search,
            searchField: 'email',
            searchOperator: 'contains',
          }
        : {},
      headers: getRequestHeaders(),
    });

    return users.map((user) => toAdminUser(user));
  });

export const setUserRole = createServerFn({ method: 'POST' })
  .validator(z.object({ userId: z.string(), role: z.enum(['admin', 'user']) }))
  .handler(async ({ data }) => {
    await auth.api.setRole({
      body: { userId: data.userId, role: data.role },
      headers: getRequestHeaders(),
    });
  });
