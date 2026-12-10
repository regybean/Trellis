import type { StreamCodec, StreamEntry } from '@acme/redis';
import { createDurableStream } from '@acme/redis';

import type { StreamReaderEvent } from '../schemas/chat-schema';
import { env } from '../../env';
import { chatStreamKey } from '../chat-keys';
import { streamReaderEventSchema } from '../schemas/chat-schema';

export function encodeEvent(event: StreamReaderEvent) {
  const fields: Record<string, string> = {};
  switch (event.type) {
    case 'delta': {
      fields.chunk = event.chunk;
      return fields;
    }
    case 'done':
    case 'cancelled': {
      fields.type = event.type;
      if (event.messageId !== null) fields.messageId = event.messageId;
      return fields;
    }
    case 'error': {
      fields.type = 'error';
      return fields;
    }
  }
}

export function decodeEvent(fields: Record<string, string>): StreamReaderEvent {
  const type = fields.type;
  const candidate =
    type === undefined
      ? { type: 'delta', chunk: fields.chunk ?? '' }
      : { type, messageId: fields.messageId ?? null };
  return streamReaderEventSchema.parse(candidate);
}

const TERMINAL_TYPES = new Set(['done', 'cancelled', 'error']);

export const isTerminalEvent = (event: StreamReaderEvent) =>
  TERMINAL_TYPES.has(event.type);

export function coalesce(
  batch: StreamEntry<StreamReaderEvent>[],
): StreamEntry<StreamReaderEvent>[] {
  const out: StreamEntry<StreamReaderEvent>[] = [];
  let chunk = '';
  let deltaId: string | null = null;
  for (const { id, event } of batch) {
    if (event.type === 'delta') {
      chunk += event.chunk;
      deltaId = id;
      continue;
    }
    if (deltaId !== null)
      out.push({ id: deltaId, event: { type: 'delta', chunk } });
    chunk = '';
    deltaId = null;
    out.push({ id, event });
  }
  if (deltaId !== null)
    out.push({ id: deltaId, event: { type: 'delta', chunk } });
  return out;
}

const codec: StreamCodec<StreamReaderEvent> = {
  encode: encodeEvent,
  decode: decodeEvent,
};

export const chatStream = (conversationId: string) =>
  createDurableStream<StreamReaderEvent>({
    key: chatStreamKey(conversationId),
    ttlSeconds: env.STREAM_SAFETY_TTL,
    codec,
  });

export function createStreamWriter(conversationId: string) {
  const stream = chatStream(conversationId);
  const write = (event: StreamReaderEvent) => stream.write(event);

  return {
    delta: (chunk: string) => write({ type: 'delta', chunk }),
    done: (messageId: string) => write({ type: 'done', messageId }),
    cancelled: (messageId: string | null) =>
      write({ type: 'cancelled', messageId }),
    error: () => write({ type: 'error' }),
  };
}
