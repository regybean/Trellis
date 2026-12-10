'use client';

import { useRouter, useSearchParams } from 'next/navigation';

import type { SignUpCredentials } from '@acme/ui';
import { SignUpForm, toSameSitePath } from '@acme/ui';

import { authClient } from '~/lib/auth-client';

export default function SignUpPage() {
  const router = useRouter();
  const redirectTo = toSameSitePath(useSearchParams().get('redirect'));

  const handleSubmit = async ({ name, email, password }: SignUpCredentials) => {
    const { error } = await authClient.signUp.email({ name, email, password });

    if (error) {
      return (
        error.message ?? 'Could not create your account. Please try again.'
      );
    }

    router.replace(redirectTo);
    router.refresh();
    return null;
  };

  return (
    <div className="flex h-screen items-center justify-center">
      <SignUpForm onSubmit={handleSubmit} />
    </div>
  );
}
