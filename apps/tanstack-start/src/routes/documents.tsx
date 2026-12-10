import { createFileRoute, redirect } from '@tanstack/react-router';

import { DocumentsPage } from '@acme/ingest';

import { getAuthState } from '../lib/auth';
import { redirectToSignIn } from '../lib/auth-redirect';

export const Route = createFileRoute('/documents')({
  beforeLoad: async ({ location }) => {
    const { userId } = await getAuthState();
    if (!userId) {
      throw redirect(redirectToSignIn(location.href));
    }
  },
  component: DocumentsRoute,
});

function DocumentsRoute() {
  return (
    <div className="min-h-full flex-grow space-y-6 p-5">
      <h1 className="font-mono text-2xl font-semibold">documents</h1>
      <DocumentsPage />
    </div>
  );
}
