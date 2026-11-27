import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reciprocalRankFusion } from '../src/rag.js';

const hit = (id, by) => ({ chunkId: id, content: `chunk ${id}`, score: 0, matchedBy: [by] });

test('a chunk found by both searches outranks chunks found by one', () => {
  const vector = [hit(1, 'vector'), hit(2, 'vector'), hit(3, 'vector')];
  const keyword = [hit(4, 'keyword'), hit(3, 'keyword')];
  const merged = reciprocalRankFusion([vector, keyword], 3);

  assert.equal(merged[0].chunkId, 3);
  assert.deepEqual(merged[0].matchedBy, ['vector', 'keyword']);
  assert.equal(merged.length, 3);
});
