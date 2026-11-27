# Concepts

A glossary for the terms used in this repo, written for software engineers. Each entry points to where it lives in the code.

### RAG (retrieval-augmented generation)

At request time, search your own data for relevant text, paste it into the prompt, and ask the LLM to answer from it. The model's weights never change. Code: `ask()` in [`src/rag.js`](../src/rag.js).

Why not the alternatives:
- **Fine-tuning** teaches style and behavior well, but it's an unreliable way to store facts, and it goes stale the moment your data changes.
- **Stuffing everything into the prompt** works for small corpora, but it's slow and expensive per request, and answer quality drops when the relevant part is buried in a huge context.

### Embedding

An array of floats (768 of them here) produced by an embedding model, such that texts with similar meaning get similar arrays. Embedding models are separate from chat models: smaller, faster, and cheap. Code: [`src/providers/embeddings.js`](../src/providers/embeddings.js). See it: Lab 1.

Vectors from different embedding models are not comparable. Switching models means re-embedding everything.

### Cosine similarity / cosine distance

How "close" two vectors are, measured by the angle between them. Similarity 1 means the same direction. pgvector's `<=>` operator returns cosine *distance* (`1 - similarity`), so `ORDER BY embedding <=> query` puts the best match first. Code: `vectorSearch()` and [`scripts/similarity.js`](../scripts/similarity.js).

### Chunk

A piece of a document small enough to embed meaningfully and to fit several into a prompt. Chunking strategy has a big effect on quality. Code: [`src/chunker.js`](../src/chunker.js). See it: Lab 2.

### Chunk overlap

Repeating the end of one chunk at the start of the next so a sentence that spans a boundary isn't cut off from its context. `CHUNK_OVERLAP_CHARS` in `.env`.

### Top-k

How many chunks retrieval returns and the prompt includes. Too few and the answer may be missing; too many and you pay for tokens and dilute the context. The `k` parameter on `/search` and `/ask`.

### pgvector

A Postgres extension that adds a `vector(N)` column type, distance operators (`<=>`, `<->`, `<#>`) and vector indexes. It means your "vector database" is the Postgres you already run, with joins, transactions and `WHERE` clauses. Schema: [`db/init.sql`](../db/init.sql).

### HNSW index

An approximate nearest neighbor (ANN) index. Exact search compares the query against every row; HNSW walks a graph to find *almost* the best matches much faster. With a few dozen chunks Postgres ignores it and just scans. It matters at hundreds of thousands of rows.

### Full-text search (tsvector / tsquery)

Postgres's built-in keyword search. `tsvector` is a pre-processed list of word stems for a row; `tsquery` is the search terms. Good at exact terms (error codes, names, SKUs), bad at paraphrases. Code: `keywordSearch()`.

### Hybrid search

Running vector and keyword search together and merging the results, so each covers the other's blind spots. Code: `search()` with `mode: 'hybrid'`. See it: Lab 4.

### Reciprocal Rank Fusion (RRF)

A simple way to merge ranked lists whose scores aren't on the same scale. Each result earns `1 / (60 + rank)` from every list it appears in; sum and sort. Results that rank well in both lists rise to the top. Code: `reciprocalRankFusion()`.

### Metadata filtering

Restricting search to documents whose metadata matches, e.g. `{"department": "hr"}`. This is where access control belongs: in the query, before the LLM sees anything. Code: the `filter` parameter and `d.metadata @> $3::jsonb`. See it: Lab 7.

### Grounding

Making the model answer only from the provided context, and cite it. Done with instructions in the system prompt, plus citations (`[1]`) you can check against `sources`. Code: `SYSTEM_PROMPT` in `src/rag.js`.

### Hallucination

A confident answer that isn't supported by the context (or by reality). In RAG it usually comes from missing context (retrieval failed) or weak instructions. See it: Labs 5 and 6.

### Retrieval eval: hit@k and MRR

A list of questions with the chunk each one *should* retrieve. **hit@k** is the share of questions where that chunk appears in the top k. **MRR** (mean reciprocal rank) also rewards ranking it first: 1.0 if always #1, 0.5 if always #2. Code: [`scripts/eval.js`](../scripts/eval.js) and [`eval/questions.json`](../eval/questions.json). See it: Lab 8.

### Reranking (not implemented here)

A second-stage model that reads the question and each candidate chunk *together* and scores relevance. More accurate than embeddings, too slow to run over the whole corpus, so it's used on the top 20 to 50 candidates only.

### Agentic RAG (not implemented here)

Instead of always retrieving once, give an agent a `search` tool and let it decide when to search, what to search for, and whether to search again.
