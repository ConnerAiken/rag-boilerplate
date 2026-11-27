-- Runs once, the first time the Postgres container starts with an empty volume.
-- To re-run it: docker compose down -v && docker compose up

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE documents (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title       text NOT NULL,
  source      text,
  -- Free-form tags. Used for filtering at query time, e.g. {"department": "hr"}.
  -- This is where you'd enforce access control: filter by what the caller may see.
  metadata    jsonb NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE chunks (
  id           bigserial PRIMARY KEY,
  document_id  uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  chunk_index  int NOT NULL,
  heading      text,
  content      text NOT NULL,

  -- 768 matches nomic-embed-text. If you change models, change this AND EMBED_DIM.
  embedding    vector(768) NOT NULL,

  -- Full-text search column for keyword search. Postgres keeps it in sync automatically.
  tsv          tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED
);

-- Approximate nearest neighbor index for fast vector search (cosine distance).
-- With a few hundred rows Postgres will just scan; this matters at 100k+ chunks.
CREATE INDEX chunks_embedding_hnsw ON chunks USING hnsw (embedding vector_cosine_ops);

-- Inverted index for keyword search.
CREATE INDEX chunks_tsv_gin ON chunks USING gin (tsv);

CREATE INDEX chunks_document_id ON chunks (document_id);
CREATE INDEX documents_metadata_gin ON documents USING gin (metadata);
