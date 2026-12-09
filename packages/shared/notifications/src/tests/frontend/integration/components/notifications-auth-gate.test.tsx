import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  AppQueryClientProvider,
  AuthStatusProvider,
  resolvedAuthStatus,
} from '@acme/hooks';

import { NotificationsProvider } from '../../../../index';
import { shouldTailNotifications } from '../../../../notifications-provider';

describe('notifications auth gate', () => {
  it('tails once the viewer is signed in', () => {
    expect(shouldTailNotifications(resolvedAuthStatus('user-1'))).toBe(true);
  });

  it('tails in an app with no auth provider', () => {
    expect(shouldTailNotifications(null)).toBe(true);
  });

  it('withholds the tail while the viewer is signed out', () => {
    expect(shouldTailNotifications(resolvedAuthStatus(null))).toBe(false);
  });

  it('withholds the tail until the session has resolved', () => {
    expect(
      shouldTailNotifications({
        isLoaded: false,
        isSignedIn: false,
        userId: null,
      }),
    ).toBe(false);
  });

  it('still renders its children when the tail is withheld', async () => {
    render(
      <AppQueryClientProvider>
        <AuthStatusProvider status={resolvedAuthStatus(null)}>
          <NotificationsProvider>
            <div data-testid="child" />
          </NotificationsProvider>
        </AuthStatusProvider>
      </AppQueryClientProvider>,
    );

    expect(await screen.findByTestId('child')).toBeInTheDocument();
  });
});
