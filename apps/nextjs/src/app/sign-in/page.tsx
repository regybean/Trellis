'use client';

import { useRouter, useSearchParams } from 'next/navigation';

import type { SignInCredentials } from '@acme/ui';
import { SignInForm, toSameSitePath } from '@acme/ui';

import { authClient } from '~/lib/auth-client';

export default function SignInPage() {
  const router = useRouter();
  const redirectTo = toSameSitePath(useSearchParams().get('redirect'));

  const handleSubmit = async ({ email, password }: SignInCredentials) => {
    const { error } = await authClient.signIn.email({ email, password });

    if (error) {
      return error.message ?? 'Could not sign in. Please try again.';
    }

    router.replace(redirectTo);
    router.refresh();
    return null;
  };

  return (
    <div className="flex h-screen items-center justify-center">
      <SignInForm onSubmit={handleSubmit} />
    </div>
  );
}
