import { createFileRoute, useNavigate } from '@tanstack/react-router';

import type { SignInCredentials } from '@acme/ui';
import { authSearchSchema, SignInForm } from '@acme/ui';

import { authClient } from '~/lib/auth-client';

// @acme/auth ADR 0001
export const Route = createFileRoute('/sign-in')({
  validateSearch: authSearchSchema,
  component: SignInRoute,
});

function SignInRoute() {
  const { redirect } = Route.useSearch();
  const navigate = useNavigate();

  const submit = async (credentials: SignInCredentials) => {
    const { error } = await authClient.signIn.email(credentials);

    if (error) {
      return error.message ?? 'Could not sign in. Check your details.';
    }

    await navigate({ href: redirect ?? '/', reloadDocument: true });
    return null;
  };

  return (
    <div className="flex h-full items-center justify-center p-6">
      <SignInForm onSubmit={submit} />
    </div>
  );
}
