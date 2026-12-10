import type { SharedV3ProviderOptions } from '@ai-sdk/provider';

import type { ChatConfig, EmbedConfig } from './model-schemas';
import {
  bedrockChatModel,
  bedrockEmbedModel,
  bedrockTitleModel,
} from './bedrock';
import { env, validateModelSecrets } from './env';
import { ollamaChatModel, ollamaEmbedModel, ollamaTitleModel } from './ollama';
import { openrouterChatModel, openrouterTitleModel } from './openrouter';

type EmbedProvider = EmbedConfig['provider'];

export function resolveChatModel(chat: ChatConfig) {
  switch (chat.provider) {
    case 'bedrock': {
      return bedrockChatModel(chat);
    }
    case 'openrouter': {
      return openrouterChatModel(chat);
    }
    case 'ollama': {
      return ollamaChatModel(chat);
    }
  }
}

export function resolveTitleModel(chat: ChatConfig) {
  switch (chat.provider) {
    case 'bedrock': {
      return bedrockTitleModel(chat);
    }
    case 'openrouter': {
      return openrouterTitleModel(chat);
    }
    case 'ollama': {
      return ollamaTitleModel(chat);
    }
  }
}

export function resolveEmbedModel(embed: EmbedConfig) {
  switch (embed.provider) {
    case 'bedrock': {
      return bedrockEmbedModel(embed);
    }
    case 'ollama': {
      return ollamaEmbedModel(embed);
    }
  }
}

export function embedProviderOptionsFor(
  provider: EmbedProvider,
  purpose: 'document' | 'query',
) {
  const options: SharedV3ProviderOptions = {};
  if (provider === 'bedrock') {
    options.bedrock = {
      inputType: purpose === 'document' ? 'search_document' : 'search_query',
    };
  }
  return options;
}

validateModelSecrets();

export const chatModel = resolveChatModel(env.MODELS_CHAT);
export const titleModel = resolveTitleModel(env.MODELS_CHAT);
export const embedModel = resolveEmbedModel(env.MODELS_EMBED);

export function embedProviderOptions(purpose: 'document' | 'query') {
  return embedProviderOptionsFor(env.MODELS_EMBED.provider, purpose);
}
