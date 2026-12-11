import 'server-only';

import type { TRPCDefaultErrorShape, TRPCProcedureType } from '@trpc/server';
import { context, trace } from '@opentelemetry/api';
import { TRPCError } from '@trpc/server';
import superjson from 'superjson';
import { z, ZodError } from 'zod/v4';

import { logger } from '@acme/logger';
import { getTracer, SpanStatusCode } from '@acme/telemetry/server';

import { env } from './env';

/** The role union `adminProcedure` gates on. */
export type Roles = 'admin' | 'user';

/** The injected principal, `ctx.session.user`. */
export interface InjectedUser {
  id: string;
  role?: Roles;
  email?: string;
}

/**
 * The whole of the session the platform consumes: a principal, or nothing.
 * `protectedProcedure` narrows it to a non-null `InjectedUser`.
 */
export interface InjectedSession {
  user: InjectedUser | null;
}

/**
 * The feature-agnostic half of a request context: the request plus the injected
 * principal. A feature extends it with its own fields for `initTRPC.context<…>()`.
 */
export interface BaseContext {
  headers: Headers;
  req?: Request;
  res?: Response;
  /** The app's public origin (scheme + host + port), for absolute redirect URLs. */
  origin?: string;
  /** The resolved session from the app adapter (`user: null` when signed out). */
  session: InjectedSession;
}

/**
 * Runtime config for every feature's tRPC instance: superjson on the wire and a
 * `zodError` tree on the error shape. Pass to `initTRPC.context<Ctx>().create()`.
 */
export const trpcConfig = {
  transformer: superjson,
  errorFormatter({
    shape,
    error,
  }: {
    shape: TRPCDefaultErrorShape;
    error: TRPCError;
  }) {
    return {
      ...shape,
      data: {
        ...shape.data,
        zodError:
          error.cause instanceof ZodError ? z.treeifyError(error.cause) : null,
      },
    };
  },
};

/**
 * Wraps a procedure invocation in its OTel span: one span per procedure, named
 * `trpc.<path>`, carrying status, duration and any thrown error.
 */
export async function withProcedureSpan<T>(
  meta: { path: string; type: TRPCProcedureType; userId?: string },
  run: () => Promise<T>,
) {
  const start = Date.now();
  const span = getTracer().startSpan(`trpc.${meta.path}`, {}, context.active());

  span.setAttributes({
    'trpc.procedure.path': meta.path,
    'trpc.procedure.type': meta.type,
    ...(meta.userId && { 'user.id': meta.userId }),
  });

  try {
    const result = await context.with(
      trace.setSpan(context.active(), span),
      run,
    );

    span.setAttributes({
      'trpc.procedure.status': 'success',
      'trpc.duration_ms': Date.now() - start,
    });

    return result;
  } catch (error) {
    span.setAttributes({
      'trpc.procedure.status': 'error',
      'trpc.duration_ms': Date.now() - start,
    });
    span.setStatus({ code: SpanStatusCode.ERROR });

    if (error instanceof TRPCError) {
      span.setAttributes({
        'error.code': error.code,
        'error.message': error.message,
      });
    }

    if (error instanceof Error) {
      span.recordException(error);
    }

    throw error;
  } finally {
    span.end();
  }
}

/**
 * Logs a procedure's wall-clock duration, plus an artificial 100-500ms stall in
 * dev so local UIs actually render their loading states.
 */
export async function withTimingLog<T>(path: string, run: () => Promise<T>) {
  const start = Date.now();

  if (env.NODE_ENV === 'development') {
    const waitMs = Math.floor(Math.random() * 400) + 100;
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }

  const result = await run();

  logger.debug(
    { path, durationMs: Date.now() - start },
    `[TRPC] ${path} took ${Date.now() - start}ms to execute`,
  );

  return result;
}

/** The `protectedProcedure` gate: returns the principal, or throws UNAUTHORIZED. */
export function requirePrincipal(session: InjectedSession) {
  const span = trace.getActiveSpan();
  const { user } = session;

  if (!user) {
    span?.addEvent('auth.denied', { reason: 'not_authenticated' });
    throw new TRPCError({
      code: 'UNAUTHORIZED',
      message: 'You must be logged in to access this resource.',
    });
  }

  span?.addEvent('auth.granted');

  return user;
}

/** The `adminProcedure` gate: an admin principal, or UNAUTHORIZED. */
export function requireAdmin(session: InjectedSession) {
  const span = trace.getActiveSpan();
  const { user } = session;

  if (user?.role !== 'admin') {
    span?.addEvent('auth.denied', {
      reason: 'not_admin',
      actual_role: user?.role ?? 'none',
    });
    throw new TRPCError({
      code: 'UNAUTHORIZED',
      message: 'You must be an admin to access this resource.',
    });
  }

  span?.setAttributes({ 'user.role': 'admin' });
  span?.addEvent('auth.granted', { role: 'admin' });

  return user;
}
