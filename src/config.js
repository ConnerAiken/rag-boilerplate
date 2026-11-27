// All configuration comes from environment variables (see .env.example).

const env = process.env;

const defaultEmbedModels = {
  ollama: 'nomic-embed-text',
  openai: 'text-embedding-3-small',
};

const defaultChatModels = {
  ollama: 'llama3.2',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-haiku-5-5',
};

const embedProvider = env.EMBED_PROVIDER ?? 'ollama';
const chatProvider = env.CHAT_PROVIDER ?? 'ollama';

export const config = {
  port: Number(env.PORT ?? 3000),
  host: env.HOST ?? '0.0.0.0',
  databaseUrl: env.DATABASE_URL ?? 'postgres://rag:rag@localhost:5432/rag',

  embed: {
    provider: embedProvider,
    model: env.EMBED_MODEL || defaultEmbedModels[embedProvider],
    // Must match the vector(N) column in db/init.sql.
    dimensions: Number(env.EMBED_DIM ?? 768),
  },

  chat: {
    provider: chatProvider,
    model: env.CHAT_MODEL || defaultChatModels[chatProvider],
  },

  ollamaUrl: env.OLLAMA_URL ?? 'http://localhost:11434',
  openaiApiKey: env.OPENAI_API_KEY,
  anthropicApiKey: env.ANTHROPIC_API_KEY,

  chunk: {
    maxChars: Number(env.CHUNK_MAX_CHARS ?? 1000),
    overlapChars: Number(env.CHUNK_OVERLAP_CHARS ?? 150),
  },
};
