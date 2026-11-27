// The whole RAG pipeline lives in this file:
//   ingestDocument()  chunk -> embed -> store            (offline / write path)
//   search()          embed query -> nearest neighbors   (retrieval)
//   ask()             search -> build prompt -> LLM      (retrieval + generation)

import { config } from './config.js';
import { pool, toVectorLiteral } from './db.js';
import { chunkText } from './chunker.js';
import { embed } from './providers/embeddings.js';
import { complete } from './providers/chat.js';

// ---------------------------------------------------------------------------
// 1. Ingest
// ---------------------------------------------------------------------------

export async function ingestDocument({ title, content, source = null, metadata = {} }) {
  const chunks = chunkText(content, { ...config.chunk, title });
  if (chunks.length === 0) {
    const err = new Error('Document has no text to index');
    err.statusCode = 400;
    throw err;
  }

  // Embed BEFORE opening the transaction. Embedding is a slow network call,
  // and you don't want to hold a DB transaction open while you wait on it.
  const vectors = await embed(
    chunks.map((c) => c.content),
    { inputType: 'document' },
  );

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO documents (title, source, metadata) VALUES ($1, $2, $3) RETURNING id, created_at`,
      [title, source, metadata],
    );
    const documentId = rows[0].id;

    for (const [i, chunk] of chunks.entries()) {
      await client.query(
        `INSERT INTO chunks (document_id, chunk_index, heading, content, embedding)
         VALUES ($1, $2, $3, $4, $5::vector)`,
        [documentId, chunk.index, chunk.heading, chunk.content, toVectorLiteral(vectors[i])],
      );
    }

    await client.query('COMMIT');
    return { id: documentId, title, chunkCount: chunks.length, createdAt: rows[0].created_at };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// ---------------------------------------------------------------------------
// 2. Retrieve
// ---------------------------------------------------------------------------

/**
 * @param {{ query: string, k?: number, mode?: 'vector'|'keyword'|'hybrid', filter?: object }} params
 *   filter: JSON that document metadata must contain, e.g. { department: 'hr' }
 */
export async function search({ query, k = 5, mode = 'hybrid', filter = null }) {
  if (mode === 'vector') return vectorSearch(query, k, filter);
  if (mode === 'keyword') return keywordSearch(query, k, filter);

  // Hybrid: run both, pull extra candidates from each, then merge by rank.
  const candidates = k * 4;
  const [vectorHits, keywordHits] = await Promise.all([
    vectorSearch(query, candidates, filter),
    keywordSearch(query, candidates, filter),
  ]);
  return reciprocalRankFusion([vectorHits, keywordHits], k);
}

// Semantic search: "find chunks whose MEANING is close to the question".
// <=> is pgvector's cosine distance operator (0 = identical, 2 = opposite).
async function vectorSearch(query, k, filter) {
  const [queryVector] = await embed([query], { inputType: 'query' });
  const { rows } = await pool.query(
    `SELECT c.id, c.document_id, d.title, c.heading, c.content,
            1 - (c.embedding <=> $1::vector) AS score
       FROM chunks c
       JOIN documents d ON d.id = c.document_id
      WHERE ($3::jsonb IS NULL OR d.metadata @> $3::jsonb)
      ORDER BY c.embedding <=> $1::vector, c.id
      LIMIT $2`,
    [toVectorLiteral(queryVector), k, filter],
  );
  return rows.map((r) => toHit(r, 'vector'));
}

// Keyword search: classic full-text search. Great at exact terms that embeddings
// tend to blur: error codes, product SKUs, names, acronyms.
async function keywordSearch(query, k, filter) {
  // plainto_tsquery lets Postgres tokenize the input safely (it AND's the words).
  // We then swap AND for OR so a natural-language question like
  // "what do I do about ERR-4521" doesn't require every word to appear.
  const { rows } = await pool.query(
    `WITH search AS (
       SELECT replace(plainto_tsquery('english', $1)::text, '&', '|')::tsquery AS q
     )
     SELECT c.id, c.document_id, d.title, c.heading, c.content,
            ts_rank(c.tsv, search.q) AS score
       FROM chunks c
       JOIN documents d ON d.id = c.document_id
      CROSS JOIN search
      WHERE c.tsv @@ search.q
        AND ($3::jsonb IS NULL OR d.metadata @> $3::jsonb)
      ORDER BY score DESC, c.id -- tie-break so results are repeatable
      LIMIT $2`,
    [query, k, filter],
  );
  return rows.map((r) => toHit(r, 'keyword'));
}

/**
 * Reciprocal Rank Fusion: merge ranked lists without caring that their scores
 * are on different scales (cosine similarity vs ts_rank). Each hit earns
 * 1 / (60 + rank) from every list it appears in. 60 is the standard constant.
 */
export function reciprocalRankFusion(lists, k, constant = 60) {
  const merged = new Map();
  for (const list of lists) {
    list.forEach((hit, rank) => {
      const existing = merged.get(hit.chunkId);
      const add = 1 / (constant + rank + 1);
      if (existing) {
        existing.score += add;
        existing.matchedBy = [...new Set([...existing.matchedBy, ...hit.matchedBy])];
      } else {
        merged.set(hit.chunkId, { ...hit, score: add });
      }
    });
  }
  return [...merged.values()].sort((a, b) => b.score - a.score || a.chunkId - b.chunkId).slice(0, k);
}

function toHit(row, matchedBy) {
  return {
    chunkId: Number(row.id),
    documentId: row.document_id,
    title: row.title,
    heading: row.heading,
    content: row.content,
    score: Number(row.score),
    matchedBy: [matchedBy],
  };
}

// ---------------------------------------------------------------------------
// 3. Generate
// ---------------------------------------------------------------------------

const SYSTEM_PROMPT = `You are a helpful assistant that answers questions using ONLY the provided context.
- Cite the sources you used with their number in square brackets, like [1] or [2][3].
- If the context does not contain the answer, say you don't know. Do not guess or use outside knowledge.
- Be concise.`;

export async function ask({ question, k = 5, mode = 'hybrid', filter = null, debug = false }) {
  const hits = await search({ query: question, k, mode, filter });

  // No context means the model would just be guessing, so don't even call it.
  if (hits.length === 0) {
    return { answer: "I couldn't find anything relevant in the indexed documents.", sources: [] };
  }

  // Number each chunk so the model can cite it and we can map citations back.
  const context = hits.map((h, i) => `[${i + 1}] ${h.content}`).join('\n\n---\n\n');
  const user = `Context:\n${context}\n\nQuestion: ${question}`;

  const answer = await complete({ system: SYSTEM_PROMPT, user });

  return {
    answer,
    sources: hits.map((h, i) => ({
      ref: i + 1,
      documentId: h.documentId,
      title: h.title,
      heading: h.heading,
      score: h.score,
      matchedBy: h.matchedBy,
      snippet: h.content.slice(0, 200),
    })),
    // debug: true shows you exactly what the LLM saw. The best way to learn RAG.
    ...(debug && { prompt: { system: SYSTEM_PROMPT, user }, model: config.chat }),
  };
}
