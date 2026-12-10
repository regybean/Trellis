import type { EmbeddingModelV3, LanguageModelV3 } from '@ai-sdk/provider';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';

import type { OllamaChatConfig, OllamaEmbedConfig } from './model-schemas';

function ollamaProvider(baseUrl: string) {
  return createOpenAICompatible({ name: 'ollama', baseURL: baseUrl });
}

export function ollamaChatModel(chat: OllamaChatConfig): LanguageModelV3 {
  return ollamaProvider(chat.baseUrl).chatModel(chat.model);
}

export function ollamaTitleModel(chat: OllamaChatConfig): LanguageModelV3 {
  return ollamaProvider(chat.baseUrl).chatModel(chat.titleModel ?? chat.model);
}

export function ollamaEmbedModel(embed: OllamaEmbedConfig): EmbeddingModelV3 {
  return ollamaProvider(embed.baseUrl).embeddingModel(embed.model);
}
