// The "generation" half of RAG: a plain LLM call.
// Nothing RAG-specific happens here. The magic is in what we put in the prompt.

import { config } from '../config.js';
import { postJson, ProviderError } from './http.js';

/**
 * @param {{ system: string, user: string }} prompt
 * @returns {Promise<string>} the model's answer
 */
export async function complete({ system, user }) {
  const { provider, model } = config.chat;

  if (provider === 'ollama') {
    const data = await postJson(`${config.ollamaUrl}/api/chat`, {
      model,
      stream: false,
      options: { temperature: 0.1 },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    });
    return data.message.content;
  }

  if (provider === 'openai') {
    if (!config.openaiApiKey) throw new ProviderError('OPENAI_API_KEY is not set');
    const data = await postJson(
      'https://api.openai.com/v1/chat/completions',
      {
        model,
        temperature: 0.1,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      },
      { authorization: `Bearer ${config.openaiApiKey}` },
    );
    return data.choices[0].message.content;
  }

  if (provider === 'anthropic') {
    if (!config.anthropicApiKey) throw new ProviderError('ANTHROPIC_API_KEY is not set');
    const data = await postJson(
      'https://api.anthropic.com/v1/messages',
      {
        model,
        max_tokens: 1024,
        temperature: 0.1,
        system,
        messages: [{ role: 'user', content: user }],
      },
      { 'x-api-key': config.anthropicApiKey, 'anthropic-version': '2023-06-01' },
    );
    return data.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('');
  }

  throw new ProviderError(`Unknown CHAT_PROVIDER "${provider}" (use ollama, openai or anthropic)`);
}
