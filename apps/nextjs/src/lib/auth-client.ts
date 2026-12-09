import { adminClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';

// @acme/auth ADR 0001
export const authClient = createAuthClient({ plugins: [adminClient()] });
