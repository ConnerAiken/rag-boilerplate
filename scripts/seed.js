// Loads everything in sample-docs/ through the API (same path Postman uses).
//   From your machine:   npm run seed
//   Inside Docker:       docker compose exec api npm run seed

import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const apiUrl = process.env.API_URL ?? 'http://localhost:3000';
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'sample-docs');
const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));

for (const entry of manifest) {
  const content = await readFile(join(dir, entry.file), 'utf8');
  const res = await fetch(`${apiUrl}/documents`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title: entry.title, content, source: entry.file, metadata: entry.metadata }),
  });
  const body = await res.json();
  if (!res.ok) {
    console.error(`x ${entry.file}: ${body.message}`);
    process.exitCode = 1;
    continue;
  }
  console.log(`+ ${entry.file} -> ${body.id} (${body.chunkCount} chunks)`);
}
