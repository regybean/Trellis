export const MODELS_DEVELOPMENT_PROFILE = {
  MODELS_CHAT: {
    provider: 'ollama',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen2.5:1.5b',
  },
  MODELS_EMBED: {
    provider: 'ollama',
    baseUrl: 'http://localhost:11434/v1',
    model: 'nomic-embed-text',
    dimensions: 768,
  },
} as const;
