import 'server-only';

import { initAuth } from '@acme/auth/server';

import { env } from '~/env';

// @acme/auth ADR 0001
export const auth = initAuth({ baseUrl: env.BETTER_AUTH_URL });
