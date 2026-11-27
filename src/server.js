import Fastify from 'fastify';
import { config } from './config.js';
import { pool } from './db.js';
import documentRoutes from './routes/documents.js';
import queryRoutes from './routes/query.js';

export function buildApp(opts = {}) {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'info' }, ...opts });

  app.get('/health', async () => {
    await pool.query('SELECT 1');
    return { ok: true, embed: config.embed, chat: config.chat };
  });

  app.register(documentRoutes);
  app.register(queryRoutes);

  app.setErrorHandler((err, req, reply) => {
    const status = err.statusCode ?? 500;
    if (status >= 500) req.log.error(err);
    reply.code(status).send({ error: err.name, message: err.message });
  });

  app.addHook('onClose', async () => pool.end());
  return app;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const app = buildApp();
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => app.close().then(() => process.exit(0)));
  }
  await app.listen({ port: config.port, host: config.host });
}
