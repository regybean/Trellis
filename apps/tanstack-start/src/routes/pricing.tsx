import { createFileRoute } from '@tanstack/react-router';

import { PricingPage } from '@acme/billing';

export const Route = createFileRoute('/pricing')({
  component: PricingRoute,
});

function PricingRoute() {
  const { role } = Route.useRouteContext();

  return (
    <div className="min-h-full flex-grow p-5">
      <PricingPage adminPath={role === 'admin' ? '/admin' : undefined} />
    </div>
  );
}
