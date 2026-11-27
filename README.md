# RAG Boilerplate: learn retrieval-augmented generation by running it

[![CI](https://github.com/ConnerAiken/rag-boilerplate/actions/workflows/ci.yml/badge.svg)](https://github.com/ConnerAiken/rag-boilerplate/actions/workflows/ci.yml)

A small, complete RAG system you can read in one sitting and run on your laptop with no API keys. It's built for software engineers who want to understand how RAG works by poking at a real one, not by reading about it.

- **Fastify** API, about 650 lines of heavily commented app code
- **Postgres + pgvector** for vector search, and Postgres full-text search for keyword search
- **Ollama** for local embeddings and chat (switch to OpenAI or Anthropic with one env var)
- **Docker Compose** runs everything
- **Postman collection** and **8 hands-on labs** that walk you through it
- **A retrieval eval** so you can measure changes instead of guessing

No LLM SDKs and no ORM: every model call is a plain `fetch` and every query is plain SQL, so nothing is hidden.

## What you'll learn

By the end of the [learning path](docs/LEARNING_PATH.md) you'll have seen, on real data:

- what an embedding is, and why "vacation" finds a chunk about "paid time off"
- how chunking decisions change what can be found
- that vector search is just `ORDER BY embedding <=> $1` in Postgres
- why production systems combine vector and keyword search, with numbers to prove it
- that the "generation" half is string concatenation, and what the LLM actually sees
- how a one-line prompt change turns "I don't know" into a confident made-up answer
- where access control belongs in a RAG system (hint: not the prompt)
- how to measure retrieval quality with hit@k and MRR

## How it works

The LLM never learns your data. On every request you **look up** the relevant pieces of your data and **paste them into the prompt**.

```mermaid
flowchart LR
  subgraph Ingest["Ingest (POST /documents)"]
    D[Document] --> C[Chunker] --> E1[Embedding model] --> DB[(Postgres + pgvector)]
  end
  subgraph Ask["Ask (POST /ask)"]
    Q[Question] --> E2[Embedding model] --> S[Vector search + keyword search]
    DB --> S
    S --> P["Prompt = instructions + top-k chunks + question"] --> L[LLM] --> A[Answer with citations]
  end
```

## Quick start

**Prerequisites:** Docker with Compose v2.20 or newer, and about 4 GB of free disk for the models. Node 22 and `jq` are optional.

```bash
git clone https://github.com/ConnerAiken/rag-boilerplate.git
cd rag-boilerplate
cp .env.example .env
docker compose up --build
```

The first run downloads two local models (about 2.3 GB) before the API starts. Wait for `Server listening at http://0.0.0.0:3000`.

> **On a Mac?** Ollama in Docker can't use the Apple GPU, so answers take 10 to 30 seconds. For much faster answers, run Ollama natively: see [Troubleshooting](docs/TROUBLESHOOTING.md#answers-are-very-slow-especially-on-a-mac).

In a second terminal, load the sample docs and ask something:

```bash
docker compose exec api npm run seed

curl -s localhost:3000/ask -H 'content-type: application/json' \
  -d '{"question":"How many PTO days can I carry over?"}'
```

You should get an answer citing `[1]`, plus the source chunks it came from. Now head to the **[learning path](docs/LEARNING_PATH.md)**.

### Postman

Import both files from [`postman/`](postman/):

1. `rag.postman_collection.json`
2. `local.postman_environment.json` (then select the "RAG local" environment)

Go through the folders in order. Each request's description says what to look for. To load all sample docs at once, right-click **1. Load sample docs** and choose **Run folder**.

## Docs

| | |
|---|---|
| [Learning path](docs/LEARNING_PATH.md) | 8 labs, about 2 hours in total. Start here. |
| [Concepts](docs/CONCEPTS.md) | Glossary of RAG terms, each linked to the code that implements it |
| [Troubleshooting](docs/TROUBLESHOOTING.md) | Slow answers, model errors, dimension mismatches, port conflicts |
| [Contributing](CONTRIBUTING.md) | How to propose changes |

## Repo map

Read the code in this order:

| Path | What's in it |
|---|---|
| [`db/init.sql`](db/init.sql) | Schema: `documents`, `chunks` with a `vector(768)` column and a generated `tsvector` column, plus HNSW and GIN indexes |
| [`src/chunker.js`](src/chunker.js) | Splits markdown by heading, packs paragraphs, adds overlap and a `Title > Heading` prefix |
| [`src/providers/embeddings.js`](src/providers/embeddings.js) | Text to vectors (Ollama or OpenAI) |
| [`src/providers/chat.js`](src/providers/chat.js) | A plain LLM call (Ollama, OpenAI or Anthropic) |
| [`src/rag.js`](src/rag.js) | **The whole pipeline**: `ingestDocument`, `search` (vector, keyword, hybrid), `ask` |
| [`src/routes/`](src/routes/) | Thin Fastify routes with JSON schema validation |
| [`scripts/`](scripts/) | `seed`, `similarity` (Lab 1) and `eval` (Labs 4 and 8) |
| [`eval/questions.json`](eval/questions.json) | Questions with the chunk each one should retrieve |
| [`sample-docs/`](sample-docs/) | Four fictional company docs: HR, finance, an on-call runbook, a product FAQ |
| [`postman/`](postman/) | The Postman collection and environment |

The heart of retrieval is one SQL query:

```sql
SELECT c.content, 1 - (c.embedding <=> $1::vector) AS score
  FROM chunks c JOIN documents d ON d.id = c.document_id
 WHERE d.metadata @> $2::jsonb          -- access control / filtering
 ORDER BY c.embedding <=> $1::vector    -- nearest neighbors first
 LIMIT 5;
```

And the heart of generation is string concatenation:

```js
const context = hits.map((h, i) => `[${i + 1}] ${h.content}`).join('\n\n---\n\n');
const user = `Context:\n${context}\n\nQuestion: ${question}`;
const answer = await complete({ system: SYSTEM_PROMPT, user });
```

## API

| Method | Path | What it does |
|---|---|---|
| GET | `/health` | DB check, plus which models are configured |
| POST | `/documents` | Ingest: chunk, embed, store. Body: `{ title, content, source?, metadata? }` |
| GET | `/documents` | List documents with chunk counts |
| GET | `/documents/:id` | A document and its chunks (see how it was split) |
| DELETE | `/documents/:id` | Delete a document and its chunks |
| POST | `/search` | **Retrieval only.** `{ query, k?, mode?, filter? }` |
| POST | `/ask` | **Full RAG.** `{ question, k?, mode?, filter?, debug? }` |

- `mode`: `vector`, `keyword`, or `hybrid` (default)
- `filter`: JSON the document's metadata must contain, e.g. `{"department":"hr"}`
- `debug: true`: returns the exact prompt the LLM saw

## Commands

| Command | What it does |
|---|---|
| `docker compose exec api npm run seed` | Ingest everything in `sample-docs/` |
| `docker compose exec api npm run eval -- --k 1` | Measure retrieval quality for each search mode |
| `docker compose exec api npm run similarity -- "a" "b"` | Show how similar some sentences are |
| `docker compose exec db psql -U rag -d rag` | Open a SQL shell |
| `docker compose exec db psql -U rag -d rag -c "TRUNCATE documents CASCADE"` | Delete all ingested data |
| `docker compose down -v` | Stop everything and delete the database |
| `npm test` | Unit tests (chunker and rank fusion), no Docker needed |

## Switching models

Embeddings and chat are configured separately in `.env`:

```bash
# Local embeddings, Claude for answers
EMBED_PROVIDER=ollama
CHAT_PROVIDER=anthropic
CHAT_MODEL=claude-haiku-5-5
ANTHROPIC_API_KEY=sk-ant-...
```

Run `docker compose up -d api` after editing `.env`.

If you change the **embedding** model, re-index (see the commands above). Vectors from different models aren't comparable, even when they have the same number of dimensions. If the new model has a different dimension count, also change `vector(768)` in `db/init.sql` and `EMBED_DIM`, then `docker compose down -v`.

To run without Ollama at all (both providers hosted), remove `COMPOSE_PROFILES=ollama` from `.env`.

## Running the API outside Docker

```bash
docker compose up -d db ollama ollama-pull   # just the infrastructure
npm install
npm run dev      # API on :3000 with live reload
npm run seed
```

## What this repo leaves out on purpose

It's a learning tool, so it skips things a production system needs: authentication (the `filter` would come from the logged-in user, never the request body), rate limiting, reranking, streaming, incremental re-indexing, token-based chunking, and retries. The [learning path](docs/LEARNING_PATH.md#where-to-go-next) has these as exercises.

## License

[MIT](LICENSE)
