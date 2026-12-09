import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll } from 'vitest';

import '@testing-library/jest-dom';
import '@acme/test-utils/jsdom';

export const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
