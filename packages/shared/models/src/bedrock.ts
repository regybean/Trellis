import type { EmbeddingModelV3, LanguageModelV3 } from '@ai-sdk/provider';
import { createAmazonBedrock } from '@ai-sdk/amazon-bedrock';

import type { BedrockChatConfig, BedrockEmbedConfig } from './model-schemas';

export function bedrockChatModel(chat: BedrockChatConfig): LanguageModelV3 {
  return createAmazonBedrock({ region: chat.region })(chat.model);
}

export function bedrockTitleModel(chat: BedrockChatConfig): LanguageModelV3 {
  return createAmazonBedrock({ region: chat.region })(
    chat.titleModel ?? chat.model,
  );
}

export function bedrockEmbedModel(embed: BedrockEmbedConfig): EmbeddingModelV3 {
  return createAmazonBedrock({ region: embed.region }).embedding(embed.model);
}
