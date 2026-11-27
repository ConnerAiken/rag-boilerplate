// Turns text into vectors (arrays of floats) that capture meaning.
// Texts with similar meaning end up close together in vector space,
// which is what makes "semantic search" work.

import { config } from '../config.js';
import { postJson, ProviderError } from './http.js';

const BATCH_SIZE = 32;

/**
 * @param {string[]} texts
 * @param {{ inputType?: 'document' | 'query' }} options
 *   Some models embed documents and queries slightly differently.
 * @returns {Promise<number[][]>} one vector per input text
 */
export async function embed(texts, { inputType = 'document' } = {}) {
  const vectors = [];
  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE);
    vectors.push(...(await embedBatch(batch, inputType)));
  }

  for (const v of vectors) {
    if (v.length !== config.embed.dimensions) {
      throw new ProviderError(
        `Embedding model returned ${v.length} dimensions but EMBED_DIM is ${config.embed.dimensions}. ` +
          'Make EMBED_DIM and the vector(N) column in db/init.sql match your model.',
      );
    }
  }
  return vectors;
}

async function embedBatch(texts, inputType) {
  const { provider, model, dimensions } = config.embed;

  if (provider === 'ollama') {
    // nomic-embed-text is trained with task prefixes; using them noticeably improves retrieval.
    const input = model.includes('nomic')
      ? texts.map((t) => `${inputType === 'query' ? 'search_query' : 'search_document'}: ${t}`)
      : texts;
    const data = await postJson(`${config.ollamaUrl}/api/embed`, { model, input });
    return data.embeddings;
  }

  if (provider === 'openai') {
    if (!config.openaiApiKey) throw new ProviderError('OPENAI_API_KEY is not set');
    // text-embedding-3-* models can shorten their output to any size, so we can keep vector(768).
    const data = await postJson(
      'https://api.openai.com/v1/embeddings',
      { model, input: texts, dimensions },
      { authorization: `Bearer ${config.openaiApiKey}` },
    );
    return data.data.map((d) => d.embedding);
  }

  throw new ProviderError(`Unknown EMBED_PROVIDER "${provider}" (use ollama or openai)`);
}
