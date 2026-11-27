import { pool } from '../db.js';
import { ingestDocument } from '../rag.js';

const createSchema = {
  body: {
    type: 'object',
    required: ['title', 'content'],
    additionalProperties: false,
    properties: {
      title: { type: 'string', minLength: 1 },
      content: { type: 'string', minLength: 1 },
      source: { type: 'string' },
      metadata: { type: 'object' },
    },
  },
};

const idParams = {
  params: {
    type: 'object',
    properties: { id: { type: 'string', format: 'uuid' } },
  },
};

export default async function documentRoutes(app) {
  // Ingest: chunk + embed + store
  app.post('/documents', { schema: createSchema }, async (req, reply) => {
    const doc = await ingestDocument(req.body);
    return reply.code(201).send(doc);
  });

  app.get('/documents', async () => {
    const { rows } = await pool.query(
      `SELECT d.id, d.title, d.source, d.metadata, d.created_at, count(c.id)::int AS chunk_count
         FROM documents d
         LEFT JOIN chunks c ON c.document_id = d.id
        GROUP BY d.id
        ORDER BY d.created_at DESC`,
    );
    return rows;
  });

  // Shows how a document was chunked. Embeddings are left out (768 floats each is noise).
  app.get('/documents/:id', { schema: idParams }, async (req, reply) => {
    const { rows: docs } = await pool.query(
      `SELECT id, title, source, metadata, created_at FROM documents WHERE id = $1`,
      [req.params.id],
    );
    if (docs.length === 0) return reply.code(404).send({ error: 'Document not found' });

    const { rows: chunks } = await pool.query(
      `SELECT id, chunk_index, heading, content, length(content) AS chars
         FROM chunks WHERE document_id = $1 ORDER BY chunk_index`,
      [req.params.id],
    );
    return { ...docs[0], chunks };
  });

  app.delete('/documents/:id', { schema: idParams }, async (req, reply) => {
    const { rowCount } = await pool.query(`DELETE FROM documents WHERE id = $1`, [req.params.id]);
    if (rowCount === 0) return reply.code(404).send({ error: 'Document not found' });
    return reply.code(204).send();
  });
}
