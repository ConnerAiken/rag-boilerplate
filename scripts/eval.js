// Retrieval eval: for each question in eval/questions.json we know which chunk SHOULD come back.
// This measures retrieval only (no LLM), which is where most RAG quality problems live.
//
//   docker compose exec api npm run eval
//   docker compose exec api npm run eval -- --k 3
//
// Metrics (higher is better, 1.0 is perfect):
//   hit@k  share of questions where the expected chunk is anywhere in the top k
//   MRR    mean reciprocal rank: 1.0 if it's always #1, 0.5 if always #2, 0 if never found
//
// Re-run this every time you change chunking, the embedding model, or the search code.

import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const apiUrl = process.env.API_URL ?? 'http://localhost:3000';
const kFlag = process.argv.indexOf('--k');
const k = kFlag > -1 ? Number(process.argv[kFlag + 1]) : 5;
const verbose = process.argv.includes('--verbose');

const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'eval', 'questions.json');
const cases = JSON.parse(await readFile(file, 'utf8'));

async function search(query, mode) {
  const res = await fetch(`${apiUrl}/search`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, k, mode }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`${res.status} ${body.message}`);
  return body.results;
}

const summary = [];
for (const mode of ['vector', 'keyword', 'hybrid']) {
  let hits = 0;
  let reciprocalRankSum = 0;
  const misses = [];

  for (const { question, expect } of cases) {
    const results = await search(question, mode);
    const rank = results.findIndex((r) => r.title === expect.title && r.heading === expect.heading) + 1;
    if (rank > 0) {
      hits++;
      reciprocalRankSum += 1 / rank;
    } else {
      misses.push({ question, got: results[0] ? `${results[0].title} > ${results[0].heading}` : '(nothing)' });
    }
    if (verbose) console.log(`${mode.padEnd(8)} rank ${rank || '-'}  ${question}`);
  }

  summary.push({ mode, [`hit@${k}`]: (hits / cases.length).toFixed(2), MRR: (reciprocalRankSum / cases.length).toFixed(2) });
  if (misses.length) {
    console.log(`\n${mode}: missed ${misses.length}/${cases.length}`);
    for (const m of misses) console.log(`  - "${m.question}"  (top result: ${m.got})`);
  }
}

console.log(`\n${cases.length} questions, k=${k}`);
console.table(summary);
