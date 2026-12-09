import { HEAD_CURSOR } from '@acme/redis';

import type { StreamReaderEvent } from '../../../api/schemas/chat-schema';
import {
  chatStream,
  coalesce,
  isTerminalEvent,
} from '../../../api/services/chat-stream';
import { readInflightTurn } from '../../../api/services/chat-turn-lifecycle';

export async function drainChatStream(
  conversationId: string,
  lastEventId?: string,
) {
  const out: { id: string; event: StreamReaderEvent }[] = [];
  for await (const entry of chatStream(conversationId).tail(
    lastEventId ?? HEAD_CURSOR,
    {
      pollMinMs: 20,
      pollMaxMs: 20,
      keepGoing: async () => (await readInflightTurn(conversationId)) !== null,
      transform: coalesce,
    },
  )) {
    out.push(entry);
    if (isTerminalEvent(entry.event)) break;
  }
  return out;
}
