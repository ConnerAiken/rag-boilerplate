import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chunkText } from '../src/chunker.js';

test('splits on headings and prefixes title > heading', () => {
  const chunks = chunkText('# Intro\n\nHello there.\n\n## Details\n\nMore text.', { title: 'Doc' });
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].content, 'Doc > Intro\n\nHello there.');
  assert.equal(chunks[1].heading, 'Details');
  assert.equal(chunks[1].content, 'Doc > Details\n\nMore text.');
});

test('packs paragraphs up to maxChars and never exceeds it (body only)', () => {
  const para = 'word '.repeat(40).trim(); // 199 chars
  const text = Array(10).fill(para).join('\n\n');
  const chunks = chunkText(text, { maxChars: 500, overlapChars: 0 });
  assert.ok(chunks.length > 1);
  for (const c of chunks) assert.ok(c.content.length <= 500, `chunk too long: ${c.content.length}`);
});

test('adds overlap from the previous chunk', () => {
  const a = 'Alpha sentence one. '.repeat(10).trim();
  const b = 'Bravo sentence two. '.repeat(10).trim();
  const chunks = chunkText(`${a}\n\n${b}`, { maxChars: 260, overlapChars: 60 });
  assert.equal(chunks.length, 2);
  assert.ok(chunks[1].content.startsWith('Alpha'), 'second chunk should start with overlap from the first');
});

test('splits a single huge paragraph by sentences', () => {
  const text = 'This is a sentence. '.repeat(200);
  const chunks = chunkText(text, { maxChars: 300, overlapChars: 0 });
  assert.ok(chunks.length >= 10);
  for (const c of chunks) assert.ok(c.content.length <= 300);
});

test('empty input gives no chunks', () => {
  assert.deepEqual(chunkText('   \n\n  '), []);
});
