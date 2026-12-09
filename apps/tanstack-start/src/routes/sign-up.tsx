import { createFileRoute, useNavigate } from '@tanstack/react-router';

import type { SignUpCredentials } from '@acme/ui';
import { authSearchSchema, SignUpForm } from '@acme/ui';

import { authClient } from '~/lib/auth-client';

export const Route = createFileRoute('/sign-up')({
  validateSearch: authSearchSchema,
  component: SignUpRoute,
});

function SignUpRoute() {
  const { redirect } = Route.useSearch();
  const navigate = useNavigate();

  const submit = async (credentials: SignUpCredentials) => {
    const { error } = await authClient.signUp.email(credentials);

    if (error) {
      return error.message ?? 'Could not create your account.';
    }

    await navigate({ href: redirect ?? '/', reloadDocument: true });
    return null;
  };

  return (
    <div className="flex h-full items-center justify-center p-6">
      <SignUpForm onSubmit={submit} />
    </div>
  );
}
