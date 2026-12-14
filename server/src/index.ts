import 'dotenv/config';
import { loadConfig } from './config.js';
import { createDb } from './db/index.js';
import { createProviders } from './providers/index.js';
import { buildServer } from './server.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const db = await createDb(config);
  const providers = createProviders(config);
  const app = await buildServer({ config, db, providers });

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'shutting down');
    await app.close();
    await db.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ port: config.PORT, host: config.HOST });
  app.log.info(
    { database: db.kind, llm: providers.llm.name, embeddings: providers.embedder.name },
    `DocuMind API ready on http://${config.HOST}:${config.PORT}`,
  );
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
