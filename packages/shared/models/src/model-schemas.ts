import { z } from 'zod/v4';

const ollamaConnection = { baseUrl: z.url() };
const bedrockConnection = { region: z.string().nonempty() };

const model = z.string().nonempty();
const titleModel = z.string().optional();
const dimensions = z.coerce.number().int().positive();

export const chatConfigSchema = z.discriminatedUnion('provider', [
  z.object({
    provider: z.literal('ollama'),
    ...ollamaConnection,
    model,
    titleModel,
  }),
  z.object({
    provider: z.literal('bedrock'),
    ...bedrockConnection,
    model,
    titleModel,
  }),
  z.object({ provider: z.literal('openrouter'), model, titleModel }),
]);

export const embedConfigSchema = z.discriminatedUnion('provider', [
  z.object({
    provider: z.literal('ollama'),
    ...ollamaConnection,
    model,
    dimensions,
  }),
  z.object({
    provider: z.literal('bedrock'),
    ...bedrockConnection,
    model,
    dimensions,
  }),
]);

export type ChatConfig = z.output<typeof chatConfigSchema>;
export type EmbedConfig = z.output<typeof embedConfigSchema>;
export type OllamaChatConfig = Extract<ChatConfig, { provider: 'ollama' }>;
export type BedrockChatConfig = Extract<ChatConfig, { provider: 'bedrock' }>;
export type OpenRouterChatConfig = Extract<
  ChatConfig,
  { provider: 'openrouter' }
>;
export type OllamaEmbedConfig = Extract<EmbedConfig, { provider: 'ollama' }>;
export type BedrockEmbedConfig = Extract<EmbedConfig, { provider: 'bedrock' }>;
