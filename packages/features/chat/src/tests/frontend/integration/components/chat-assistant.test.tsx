import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { setupServer } from 'msw/node';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import '@testing-library/jest-dom';

import { MAX_MESSAGE_LENGTH } from '../../../../api/schemas/chat-schema';
import { ChatAssistant } from '../../../../components/chat-assistant';
import { emptySourceHandlers, renderWithProviders, trpcMsw } from '../../setup';

// scrollIntoView / scrollTo are not implemented in jsdom.
Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
  value: vi.fn(),
  writable: true,
});
Object.defineProperty(globalThis, 'scrollTo', {
  value: vi.fn(),
  writable: true,
});

const SESSION_ID = '00000000-0000-4000-8000-000000000000';

describe('ChatAssistant', () => {
  describe('rendering', () => {
    const server = setupServer();
    beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
    afterEach(() => server.resetHandlers());
    afterAll(() => server.close());
    beforeEach(() => server.use(...emptySourceHandlers()));

    it('shows the input and send button for a new session', async () => {
      server.use(trpcMsw.chat.get.query(() => []));

      renderWithProviders(<ChatAssistant sessionId={SESSION_ID} />);

      expect(screen.getByTestId('chat-input')).toBeInTheDocument();
      expect(screen.getByTestId('chat-send-button')).toBeInTheDocument();

      await waitFor(() =>
        expect(screen.getByTestId('chat-empty-state')).toBeInTheDocument(),
      );
      expect(screen.queryByTestId('message-skeleton')).toBeNull();
    });
  });

  describe('optimistic send', () => {
    const server = setupServer();
    beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
    afterEach(() => server.resetHandlers());
    afterAll(() => server.close());

    it('appends user message to DOM after clicking send', async () => {
      server.use(trpcMsw.chat.get.query(() => []));
      const user = userEvent.setup();

      renderWithProviders(<ChatAssistant sessionId={SESSION_ID} />);
      await waitFor(() =>
        expect(screen.queryByTestId('message-skeleton')).toBeNull(),
      );

      const input = screen.getByTestId('chat-input');
      const sendButton = screen.getByTestId('chat-send-button');

      const msg = 'Hello from integration test';
      await user.type(input, msg);
      await user.click(sendButton);

      await waitFor(() => expect(screen.getByText(msg)).toBeInTheDocument());
    });

    it('appends user message after pressing Enter', async () => {
      server.use(trpcMsw.chat.get.query(() => []));
      const user = userEvent.setup();

      renderWithProviders(<ChatAssistant sessionId={SESSION_ID} />);
      await waitFor(() =>
        expect(screen.queryByTestId('message-skeleton')).toBeNull(),
      );

      const input = screen.getByTestId('chat-input');
      const msg = 'Enter key test message';
      await user.type(input, msg);
      await user.type(input, '{Enter}');

      await waitFor(() => expect(screen.getByText(msg)).toBeInTheDocument());
    });
  });

  describe('message too long', () => {
    const server = setupServer();
    beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
    afterEach(() => server.resetHandlers());
    afterAll(() => server.close());
    beforeEach(() => server.use(...emptySourceHandlers()));

    it('shows an error message when input exceeds MAX_MESSAGE_LENGTH', async () => {
      server.use(trpcMsw.chat.get.query(() => []));
      const user = userEvent.setup();

      renderWithProviders(<ChatAssistant sessionId={SESSION_ID} />);
      await waitFor(() =>
        expect(screen.queryByTestId('message-skeleton')).toBeNull(),
      );

      const input = screen.getByTestId('chat-input');
      const sendButton = screen.getByTestId('chat-send-button');

      const longMessage = 'a'.repeat(MAX_MESSAGE_LENGTH + 1);
      await user.click(input);
      await user.paste(longMessage);
      await user.click(sendButton);

      await waitFor(() =>
        expect(
          screen.getByText(
            `Message is too long (${longMessage.length} characters). Please keep messages under ${MAX_MESSAGE_LENGTH} characters.`,
          ),
        ).toBeInTheDocument(),
      );
    });
  });
});
