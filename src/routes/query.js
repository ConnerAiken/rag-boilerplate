import { search, ask } from '../rag.js';

const common = {
  k: { type: 'integer', minimum: 1, maximum: 20, default: 5 },
  mode: { type: 'string', enum: ['vector', 'keyword', 'hybrid'], default: 'hybrid' },
  filter: { type: 'object', description: 'Document metadata must contain this JSON, e.g. {"department":"hr"}' },
};

export default async function queryRoutes(app) {
  // Retrieval only. Use this to see what the LLM WOULD be given. Most RAG bugs show up here.
  app.post(
    '/search',
    {
      schema: {
        body: {
          type: 'object',
          required: ['query'],
          additionalProperties: false,
          properties: { query: { type: 'string', minLength: 1 }, ...common },
        },
      },
    },
    async (req) => {
      const results = await search(req.body);
      return { query: req.body.query, mode: req.body.mode, results };
    },
  );

  // Full RAG: retrieve, then generate an answer with citations.
  app.post(
    '/ask',
    {
      schema: {
        body: {
          type: 'object',
          required: ['question'],
          additionalProperties: false,
          properties: {
            question: { type: 'string', minLength: 1 },
            ...common,
            debug: { type: 'boolean', default: false },
          },
        },
      },
    },
    async (req) => ask(req.body),
  );
}
