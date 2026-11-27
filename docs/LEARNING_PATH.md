# Learning path

Eight short labs, in order. Each one takes 10 to 20 minutes. You change one thing, run something, and look at what happened. That's the fastest way to build intuition for RAG.

Before you start: finish the [Quick start](../README.md#quick-start) so the stack is running and the sample docs are loaded. Skim [CONCEPTS.md](CONCEPTS.md) if any term below is new.

All commands assume Docker. `api` is the container running the Fastify app.

> Numbers in this guide came from `nomic-embed-text` and `llama3.2`. Yours may differ a little with other model versions. Look at the patterns, not the exact digits.

---

## Lab 1: What an embedding actually is

**Goal:** see that an embedding is just an array of numbers, and that similar meanings produce similar arrays.

```bash
docker compose exec api npm run similarity
```

You'll see the first few numbers of a 768-dimension vector, then a similarity matrix:

```
          #1     #2     #3     #4     #5
#1     1.000  0.632  0.460  0.451  0.474     #1 How much vacation do I get each year?
#2     0.632  1.000  0.571  0.518  0.534     #2 Employees accrue 18 days of paid time off per year.
#3     0.460  0.571  1.000  0.405  0.453     #3 The daily meal allowance is $75.
#4     0.451  0.518  0.405  1.000  0.708     #4 ERR-4521 fires when the telemetry queue backs up.
#5     0.474  0.534  0.453  0.708  1.000     #5 ERR-3307 means the dashboard returns 503.
```

**Notice:**
- #1 and #2 share almost no words ("vacation" vs "paid time off") but are the most similar pair in their row. That's semantic search.
- #4 and #5 are the most similar pair overall, even though they're about different errors. The model sees "error code + system problem" and stops caring which code. Remember this for Lab 4.
- Nothing is near 0. Unrelated sentences still score 0.4 to 0.5 with this model. Similarity is relative: compare scores against each other, not against a fixed cutoff.

**Try:** pass your own sentences.

```bash
docker compose exec api npm run similarity -- "I love dogs" "Puppies are great" "Postgres is a database" "I hate dogs"
```

<details>
<summary>What do you expect for "I love dogs" vs "I hate dogs"?</summary>

In our run, "I love dogs" vs "I hate dogs" scored 0.85, *higher* than "I love dogs" vs "Puppies are great" (0.74). Embeddings capture topic much more than stance or negation. "Is the refund policy generous?" and "Is the refund policy strict?" retrieve the same chunks, which is usually what you want, but it means retrieval alone can't answer yes/no questions. The LLM has to read the chunk.
</details>

**Code to read:** [`scripts/similarity.js`](../scripts/similarity.js) (cosine similarity is 10 lines) and [`src/providers/embeddings.js`](../src/providers/embeddings.js).

---

## Lab 2: Chunking

**Goal:** see how a document is split, and why it matters.

(Commands below use `jq` to make JSON readable. Drop the `| jq ...` part if you don't have it.)

In Postman, run **2. Inspect documents > List documents**, copy an `id`, and open it with **Get document (see its chunks)**. Or:

```bash
curl -s localhost:3000/documents | jq '.[] | {id, title, chunk_count}'
curl -s localhost:3000/documents/<id> | jq '.chunks[] | {heading, chars, content}'
```

**Notice:**
- Each markdown heading starts a new chunk, so a chunk never mixes two topics.
- Every chunk begins with `Title > Heading`. Without it, a chunk that says "Up to 5 unused days can be carried over" doesn't say days of *what*. That prefix gets embedded too, which is why "PTO carryover" finds it.

**Try:** make chunks tiny, re-index, and measure.

1. In `.env`, set `CHUNK_MAX_CHARS=200` and `CHUNK_OVERLAP_CHARS=0`.
2. Recreate the API and re-index:

   ```bash
   docker compose up -d api
   docker compose exec db psql -U rag -d rag -c "TRUNCATE documents CASCADE"
   docker compose exec api npm run seed
   docker compose exec api npm run eval -- --k 1
   ```

3. Look at a document's chunks again. Then put the values back and repeat.

<details>
<summary>What we saw</summary>

The corpus went from 20 chunks to 33, and hybrid hit@1 dropped from 0.83 to 0.75. The Accrual section split in two: "accrue 1.5 days... 18 days per year" in one chunk, "after three years... increases to 2 days per month" in another. Ask "how much PTO do I get after 5 years?" and the model may only see half the rule.

(The eval matches on document and heading, so a split section still counts as found. A real eval on your data might check for the specific fact instead.)

Small chunks are precise but lose context. Big chunks keep context but dilute the embedding (one vector has to represent several ideas) and cost more prompt tokens. There's no universal right size. You pick it by running an eval on your own data, which is exactly what you just did.
</details>

**Code to read:** [`src/chunker.js`](../src/chunker.js), and its tests in [`test/chunker.test.js`](../test/chunker.test.js).

---

## Lab 3: The vector search query

**Goal:** see that "vector database" is just a column type and an operator.

```bash
docker compose exec db psql -U rag -d rag
```

```sql
\d chunks

-- How big is one embedding?
SELECT vector_dims(embedding) FROM chunks LIMIT 1;

-- Nearest neighbors of one chunk to all others (no model call needed):
SELECT c2.heading, round((1 - (c1.embedding <=> c2.embedding))::numeric, 3) AS similarity
  FROM chunks c1, chunks c2
 WHERE c1.heading = 'Carryover'
 ORDER BY c1.embedding <=> c2.embedding
 LIMIT 5;

-- Keyword search uses a completely separate index:
SELECT heading, ts_rank(tsv, q) AS rank
  FROM chunks, to_tsquery('english', 'receipt | reimburse') q
 WHERE tsv @@ q
 ORDER BY rank DESC;
```

**Notice:** `<=>` is cosine distance (0 means identical). `1 - distance` is the similarity score you see in the API. `tsv` is a column Postgres fills in automatically from `content`, see [`db/init.sql`](../db/init.sql).

<details>
<summary>Why does <code>reimburse</code> match "Reimbursements are paid..."?</summary>

Full-text search stems words: "reimbursements", "reimbursed" and "reimburse" all become the lexeme `reimburs`. Try `SELECT to_tsvector('english', 'Reimbursements are paid');`. Stemming is keyword search's small step toward meaning. Embeddings go much further.
</details>

---

## Lab 4: Vector vs keyword vs hybrid

**Goal:** see why production systems combine two kinds of search.

Run the Postman folder **3. Search (retrieval only)** from top to bottom and read each request's description. The two key results:

| Query | Vector | Keyword | Hybrid |
|---|---|---|---|
| "how much vacation do I get each year?" | Holidays, Meal limits, Sick leave. **Misses Accrual** (the actual answer) | Finds Accrual, but only because of the word "year" | Three PTO chunks **including Accrual** |
| "ERR-4521" | ERR-4521 0.58, ERR-3307 0.51: close together | ERR-4521 scores **2x** ERR-3307 | ERR-4521 first |

Now measure it across all the eval questions:

```bash
docker compose exec api npm run eval -- --k 1
```

```
vector: missed 2/12
  - "How many days of PTO do I get per year?"  (top result: Paid Time Off Policy > Sick leave)
  - "how much vacation do I get each year?"  (top result: Paid Time Off Policy > Holidays)
keyword: missed 3/12
  - "What's the food budget on a business trip to London?"  (top result: ...Requesting time off)
  ...
┌───────────┬────────┬────────┐
│ mode      │ hit@1  │ MRR    │
│ 'vector'  │ '0.83' │ '0.83' │
│ 'keyword' │ '0.75' │ '0.75' │
│ 'hybrid'  │ '0.83' │ '0.83' │
└───────────┴────────┴────────┘
```

**Notice:** the two searches fail on *different* questions. Keyword fails on paraphrases ("food budget" vs "meal allowance"). Vector fails when similar-sounding sections compete (Sick leave vs Accrual). That's why fusing them helps.

**Code to read:** `search()`, `vectorSearch()`, `keywordSearch()` and `reciprocalRankFusion()` in [`src/rag.js`](../src/rag.js).

---

## Lab 5: Read the prompt

**Goal:** demystify the "generation" half. It's string concatenation.

Run Postman **4. Ask > Ask with debug (see the prompt)**, or:

```bash
curl -s localhost:3000/ask -H 'content-type: application/json' \
  -d '{"question":"ERR-4521 is firing. What should I do?","k":3,"debug":true}' | jq -r '.prompt.system, "-----", .prompt.user'
```

**Notice:** the LLM sees the system instructions, the numbered chunks and your question. Nothing else. No database, no memory, no magic. If the answer is wrong, the cause is almost always in this text: the right chunk wasn't there, or the instructions were weak.

**Try:** ask for a different number of chunks and compare the answers.

```bash
for k in 1 5; do curl -s localhost:3000/ask -H 'content-type: application/json' \
  -d "{\"question\":\"If I fly to Tokyo for a client meeting, what can I spend on meals and how do I get reimbursed?\",\"k\":$k}" | jq -r .answer; echo; done
```

<details>
<summary>What happened at k=1?</summary>

In our run, k=5 gave the right answer ($100/day in Tokyo, submit in Expensify within 30 days). k=1 only retrieved the meal-limits chunk, and the model invented a reimbursement rule ("submit a claim for meals that are part of an approved client dinner"). Too little context doesn't produce "I don't know". It often produces a confident guess.
</details>

---

## Lab 6: Grounding and hallucination

**Goal:** see how much the system prompt is doing.

1. Ask a question the docs don't answer:

   ```bash
   curl -s localhost:3000/ask -H 'content-type: application/json' \
     -d '{"question":"Does the warranty cover the charging dock?","k":3}' | jq -r .answer
   ```

   You should get something like *"I don't know. The provided context does not mention the charging dock."*

2. Open [`src/rag.js`](../src/rag.js) and temporarily replace `SYSTEM_PROMPT` with:

   ```js
   const SYSTEM_PROMPT = `You are a helpful assistant. Be concise.`;
   ```

   The API reloads automatically when you save. Ask again.

<details>
<summary>What we got</summary>

*"No, the warranty does not cover damage from collisions caused by obstacles placed in mapped lanes, which includes damage to the charging dock."* The docs never say that. The model found a nearby sentence and stretched it into a confident answer. Same retrieval, same chunks; only the instructions changed.
</details>

Put the original prompt back (`git checkout src/rag.js`).

**Takeaway:** retrieval always returns *something*, even for questions your docs can't answer. The "say you don't know" instruction (and, in production, a similarity threshold) is what stops the model from filling the gap.

---

## Lab 7: Access control

**Goal:** see where permissions belong in a RAG system.

Run Postman **4. Ask > Ask with a permission filter**. It asks "How much PTO do I get?" as an external customer who may only see `{"visibility":"public"}` docs. The HR policy is filtered out in SQL, so the model never sees it and answers that it doesn't know.

**Notice:** the filter is a `WHERE d.metadata @> $3` clause in the search query. That's the right place. Putting "don't reveal HR documents" in the prompt is not access control: a clever question, or a document containing instructions, can talk the model out of it.

**Try:** add a document with `"metadata": {"visibility": "public"}` through Postman **Ingest your own document**, then search with and without the filter.

In a real app, the filter comes from the authenticated user (their tenant, role or groups), never from the request body.

---

## Lab 8: Make the eval better

**Goal:** practice the real day-to-day work of RAG engineering: change something, measure it.

The baseline from Lab 4 is `hit@1 = 0.83` for hybrid. Both misses are "how many PTO days per year" questions where *Sick leave* or *Holidays* beat *Accrual*. Pick one of these and see if you can move the number:

- Change chunk size or overlap (Lab 2).
- Change the chunk prefix in `chunkText()`, for example add the document's first sentence.
- Change the RRF constant (60) or how many candidates hybrid pulls (`k * 4`).
- Add more questions to [`eval/questions.json`](../eval/questions.json), especially ones you think will fail. An eval that always scores 1.0 isn't telling you anything.

Every change: re-index if you touched chunking, then `npm run eval -- --k 1`. Keep a note of what you tried and what happened. That log is worth more than any single tuning trick.

---

## Where to go next

Ideas for extending this repo, roughly from easiest to hardest. Each is a good self-directed exercise.

1. **Ingest your own docs.** Drop markdown into `sample-docs/`, add it to `manifest.json`, write 5 eval questions for it.
2. **Similarity threshold.** In `ask()`, skip the LLM when the best vector score is below a cutoff. Use `npm run similarity` and the eval to pick a value.
3. **Switch the answer model.** Set `CHAT_PROVIDER=anthropic` in `.env` and rerun Labs 5 and 6. Bigger models follow "say you don't know" more reliably.
4. **Streaming.** Stream `/ask` responses with server-sent events.
5. **Reranking.** Retrieve 20 candidates, rerank them with a cross-encoder model, keep the top 5. Measure with the eval.
6. **Incremental re-indexing.** Hash each document and only re-embed when it changes.
7. **Agentic RAG.** Expose `search` as a tool and let an LLM decide when to call it, and with what query.
