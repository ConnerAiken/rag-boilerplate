# Contributing

This repo is a learning resource, so the bar for changes is a bit different from a product codebase:

- **Readable beats clever.** Someone new to RAG should be able to follow the code top to bottom. Prefer plain `fetch` and SQL over SDKs and ORMs that hide what's happening.
- **Small surface area.** New features are welcome as labs or "where to go next" exercises in [`docs/LEARNING_PATH.md`](docs/LEARNING_PATH.md) before they become core code.
- **Claims match reality.** If a doc says "vector search misses X", it should be true when you run it. Re-run `npm run eval` and the Postman collection after changes and update any numbers in the docs.
- **Comments explain why.** Especially the RAG-specific decisions (why embed before the transaction, why OR the keyword terms, and so on).

## Before opening a PR

```bash
npm test                          # unit tests
docker compose up -d --build      # full stack
docker compose exec api npm run seed
docker compose exec api npm run eval -- --k 1
npx newman run postman/rag.postman_collection.json -e postman/local.postman_environment.json --timeout-request 300000
```

Run the Newman command against a freshly seeded database (it ingests the sample docs again and deletes one document).
