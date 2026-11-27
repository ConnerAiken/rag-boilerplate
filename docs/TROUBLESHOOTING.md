# Troubleshooting

### Answers are very slow (especially on a Mac)

Docker Desktop on macOS can't give containers access to the Apple GPU, so Ollama in Docker runs on CPU only. Run Ollama natively instead:

1. Install Ollama from [ollama.com](https://ollama.com) and start it.
2. Pull the models: `ollama pull nomic-embed-text && ollama pull llama3.2`
3. In `.env`, remove the `COMPOSE_PROFILES=ollama` line and add `OLLAMA_URL=http://host.docker.internal:11434`
4. `docker compose up -d`

The first request after startup is always slower while the model loads into memory.

### `/ask` fails with "Could not reach http://ollama:11434"

The API starts even if the model download fails, so check the downloader first:

```bash
docker compose logs ollama-pull
```

If it failed (network, disk space), rerun it with `docker compose up ollama-pull`, then retry the request.

### "model not found" from Ollama

You changed `EMBED_MODEL` or `CHAT_MODEL` in `.env` after the first start. Pull the new model: `docker compose up ollama-pull`.

### "Embedding model returned N dimensions but EMBED_DIM is 768"

Your embedding model outputs a different vector size than the database column. Either pick a 768-dimension model, or change `vector(768)` in `db/init.sql` and `EMBED_DIM` in `.env`, then recreate the database:

```bash
docker compose down -v   # deletes the database volume
docker compose up -d
docker compose exec api npm run seed
```

### Search results are bad after switching embedding models

Old chunks were embedded with the old model, and vectors from different models can't be compared. Re-index:

```bash
docker compose exec db psql -U rag -d rag -c "TRUNCATE documents CASCADE"
docker compose exec api npm run seed
```

### Changes to `db/init.sql` don't apply

It only runs when the database volume is empty. `docker compose down -v` deletes the volume (and all ingested data).

### Port 5432, 3000 or 11434 is already in use

Something else on your machine (often a local Postgres or Ollama) is using the port. Stop it, or change the left side of the port mapping in `docker-compose.yml`, e.g. `"5433:5432"`.

### Changes to `.env` don't apply

Environment variables are read when the container starts. Run `docker compose up -d api` to recreate it. Code changes in `src/` reload automatically.
