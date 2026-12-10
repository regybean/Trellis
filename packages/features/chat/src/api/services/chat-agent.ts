import type { ToolsInput } from '@mastra/core/agent';
import type { z } from 'zod';
import { Agent } from '@mastra/core/agent';
import { createVectorQueryTool } from '@mastra/rag';

import { chatModel, embedModel, embedProviderOptions } from '@acme/models';
import { indexName, memory, pgVector } from '@acme/rag';
import { retrievalContextSchema } from '@acme/rag/server';

import { getAppInfo } from '../../data/app-info';
import { env } from '../../env';

type RetrievalContext = z.infer<typeof retrievalContextSchema>;

// Retrieval over the knowledge base. The agent calls this tool to ground its
// answers; the query is embedded by the active embed provider, with any
// provider-specific options (e.g. Cohere's `search_query` input type) applied.
//
// No `topK` is passed, and that is deliberate — do not "fix" it. `topK` sits in
// this tool's LLM-facing input schema unconditionally and cannot be removed, so
// the model authors a number on every call. The request context discards it:
// the tool resolves `requestContext.get('topK') ?? inputData.topK ?? 10`, and
// `streamScopedTurn` always supplies a context carrying a server-pinned `topK`.
// Passing one here would set the fallback for a call that never reaches the
// fallback. The model's vestigial `topK` is left alone rather than suppressed,
// because overriding `description` to drop it means owning a forked copy of
// Mastra's tool prompt — which also carries the query-text guidance — and
// re-syncing it on every upgrade, to shave a few tokens off a discarded field.
//
// `enableFilter` is likewise absent on purpose. Leaving it off keeps `filter`
// out of the LLM-facing schema entirely, so the model cannot author the privacy
// boundary; a request-context `filter` takes precedence over tool input and
// self-enables filtering, so the filter still applies. There is no trade here.
//
// Module-private. `retrieval-tool-scope.test.ts` drives this tool directly
// against real pgvector, and reaches it through `chatAgent.listTools()` rather
// than an export: Mastra's inferred `RagTool` type is not nameable from outside
// its package, so exporting it fails declaration emit (TS2742).
const vectorQueryTool = createVectorQueryTool({
  vectorStore: pgVector,
  indexName,
  model: embedModel,
  providerOptions: embedProviderOptions('query'),
});

export const chatAgent = new Agent<
  string,
  ToolsInput,
  undefined,
  RetrievalContext
>({
  id: 'chat',
  name: 'chat',
  instructions: getAppInfo(env.NEXT_PUBLIC_WEBAPP).systemPrompt,
  model: chatModel,
  tools: { vectorQuery: vectorQueryTool },
  memory,
  requestContextSchema: retrievalContextSchema,
});
