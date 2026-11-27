// Chunking: split a document into pieces small enough to embed and to fit in a prompt.
//
// Strategy (simple but solid):
//   1. Split on markdown headings so a chunk never mixes two sections.
//   2. Inside a section, pack whole paragraphs until we hit maxChars.
//   3. Paragraphs that are too long get split on sentences (then hard-split as a last resort).
//   4. Carry a little overlap from the previous chunk so ideas that span a boundary survive.
//   5. Prefix every chunk with "Title > Heading" so it still makes sense on its own.
//      ("PTO accrues at 1.5 days per month" is far more findable with "Benefits > PTO" in front of it.)

/**
 * @param {string} text
 * @param {{ maxChars?: number, overlapChars?: number, title?: string }} options
 * @returns {{ index: number, heading: string, content: string }[]}
 */
export function chunkText(text, { maxChars = 1000, overlapChars = 150, title = '' } = {}) {
  const chunks = [];
  for (const { heading, body } of splitSections(text)) {
    const context = [title, heading].filter(Boolean).join(' > ');
    for (const piece of packParagraphs(body, maxChars, overlapChars)) {
      chunks.push({
        index: chunks.length,
        heading,
        content: context ? `${context}\n\n${piece}` : piece,
      });
    }
  }
  return chunks;
}

function splitSections(text) {
  const sections = [];
  let heading = '';
  let lines = [];

  const flush = () => {
    const body = lines.join('\n').trim();
    if (body) sections.push({ heading, body });
    lines = [];
  };

  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const match = line.match(/^#{1,6}\s+(.*)$/);
    if (match) {
      flush();
      heading = match[1].trim();
    } else {
      lines.push(line);
    }
  }
  flush();
  return sections;
}

function packParagraphs(body, maxChars, overlapChars) {
  const units = body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .flatMap((p) => (p.length <= maxChars ? [p] : splitLong(p, maxChars)));

  const out = [];
  let current = '';
  for (const unit of units) {
    if (!current) {
      current = unit;
    } else if (current.length + 2 + unit.length <= maxChars) {
      current += `\n\n${unit}`;
    } else {
      out.push(current);
      const overlap = tail(current, overlapChars);
      current = overlap && overlap.length + 2 + unit.length <= maxChars ? `${overlap}\n\n${unit}` : unit;
    }
  }
  if (current) out.push(current);
  return out;
}

function splitLong(paragraph, maxChars) {
  const sentences = paragraph.match(/[^.!?]+[.!?]+(\s+|$)|[^.!?]+$/g) ?? [paragraph];
  const out = [];
  let current = '';
  for (let sentence of sentences) {
    sentence = sentence.trim();
    while (sentence.length > maxChars) {
      if (current) {
        out.push(current);
        current = '';
      }
      out.push(sentence.slice(0, maxChars));
      sentence = sentence.slice(maxChars);
    }
    if (!sentence) continue;
    if (!current) current = sentence;
    else if (current.length + 1 + sentence.length <= maxChars) current += ` ${sentence}`;
    else {
      out.push(current);
      current = sentence;
    }
  }
  if (current) out.push(current);
  return out;
}

// Last ~n characters of a chunk, starting on a word boundary.
function tail(text, n) {
  if (n <= 0 || text.length <= n) return '';
  const slice = text.slice(-n);
  const firstSpace = slice.search(/\s/);
  return (firstSpace === -1 ? slice : slice.slice(firstSpace)).trim();
}
