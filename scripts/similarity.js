// See embeddings with your own eyes: embed a few sentences and print how similar each pair is.
//
//   docker compose exec api node scripts/similarity.js
//   docker compose exec api node scripts/similarity.js "I love dogs" "Puppies are great" "Postgres is a database"
//
// Cosine similarity: 1.0 = same direction (same meaning), ~0 = unrelated.
// Absolute numbers depend on the model; compare pairs against each other, not against a fixed cutoff.

import { embed } from '../src/providers/embeddings.js';

const sentences = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [
      'How much vacation do I get each year?',
      'Employees accrue 18 days of paid time off per year.',
      'The daily meal allowance is $75.',
      'ERR-4521 fires when the telemetry queue backs up.',
      'ERR-3307 means the dashboard returns 503.',
    ];

function cosine(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

const vectors = await embed(sentences, { inputType: 'document' });

console.log(`Each sentence became a vector of ${vectors[0].length} numbers. First 5 of #1:`);
console.log(`  [${vectors[0].slice(0, 5).map((n) => n.toFixed(4)).join(', ')}, ...]\n`);

const label = (i) => `#${i + 1}`;
sentences.forEach((s, i) => console.log(`${label(i)}  ${s}`));
console.log();

const width = 7;
console.log(''.padEnd(5) + sentences.map((_, i) => label(i).padStart(width)).join(''));
vectors.forEach((a, i) => {
  const row = vectors.map((b) => cosine(a, b).toFixed(3).padStart(width)).join('');
  console.log(label(i).padEnd(5) + row);
});
