import type { LanguageModelV3 } from '@ai-sdk/provider';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';

import type { OpenRouterChatConfig } from './model-schemas';

export function openrouterChatModel(
  chat: OpenRouterChatConfig,
): LanguageModelV3 {
  return createOpenRouter().chat(chat.model);
}

export function openrouterTitleModel(
  chat: OpenRouterChatConfig,
): LanguageModelV3 {
  return createOpenRouter().chat(chat.titleModel ?? chat.model);
}
