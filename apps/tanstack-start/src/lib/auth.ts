import { createServerFn } from '@tanstack/react-start';
import { getRequestHeaders } from '@tanstack/react-start/server';

import { readSessionRole } from '@acme/auth/server';

import { auth } from '~/lib/auth-server';

// @acme/auth ADR 0001
export const getAuthState = createServerFn({ method: 'GET' }).handler(
  async () => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() });

    if (!session) return { userId: null, role: null, user: null };

    const { id, name, email, image } = session.user;

    return {
      userId: id,
      role: readSessionRole(session.user),
      user: { name, email, imageUrl: image },
    };
  },
);
