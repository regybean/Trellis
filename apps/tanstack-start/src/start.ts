import { createCsrfMiddleware, createStart } from '@tanstack/react-start';

// @acme/auth ADR 0001
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === 'serverFn',
});

export const startInstance = createStart(() => ({
  requestMiddleware: [csrfMiddleware],
}));
