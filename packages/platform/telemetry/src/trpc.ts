// See ../docs/adr/0001-ambient-telemetry-no-context-object.md

import type { Span, SpanOptions, Tracer } from '@opentelemetry/api';
import { context, SpanStatusCode, trace } from '@opentelemetry/api';

const TRACER_NAME = 'trpc';

type TelemetryAttributes = Record<string, string | number | boolean>;

/** Options for creating a child span */
export interface ChildSpanOptions {
  /** Attributes to set on the span when it starts */
  attributes?: TelemetryAttributes;
  /** OpenTelemetry span options */
  spanOptions?: SpanOptions;
}

/**
 * Get the shared tracer instance for tRPC operations.
 */
export function getTracer(): Tracer {
  return trace.getTracer(TRACER_NAME);
}

/**
 * Get the currently active span from context.
 */
export function getActiveSpan(): Span | undefined {
  return trace.getActiveSpan();
}

/** Set attributes on the active span; noop when none is active. */
export function setSpanAttributes(attributes: TelemetryAttributes): void {
  trace.getActiveSpan()?.setAttributes(attributes);
}

/**
 * Run `fn` in an activated child of the active span (a new trace root when none
 * is active). Errors are recorded and the span is always ended.
 */
export async function withSpan<T>(
  name: string,
  fn: (span: Span) => Promise<T> | T,
  options?: ChildSpanOptions,
): Promise<T> {
  const childSpan = getTracer().startSpan(
    name,
    {
      ...options?.spanOptions,
      attributes: options?.attributes,
    },
    context.active(),
  );

  try {
    return await context.with(trace.setSpan(context.active(), childSpan), () =>
      fn(childSpan),
    );
  } catch (error) {
    childSpan.setStatus({ code: SpanStatusCode.ERROR });
    if (error instanceof Error) {
      childSpan.recordException(error);
    }
    throw error;
  } finally {
    childSpan.end();
  }
}

export { SpanStatusCode } from '@opentelemetry/api';
