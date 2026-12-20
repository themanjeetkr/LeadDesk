import { getConfig } from "./config.js";
import { closeDb, connectDb, ensureIndexes } from "./db.js";
import { createApp } from "./app.js";

/**
 * Boots the LeadDesk server: connects to MongoDB, ensures required indexes exist,
 * and starts listening for HTTP requests.
 */
async function start() {
  const config = getConfig();
  const db = await connectDb(config.mongoUri);
  await ensureIndexes(db);

  const app = createApp({ db, config });
  const server = app.listen(config.port, () => {
    console.log(`LeadDesk server listening on http://localhost:${config.port} (${config.nodeEnv})`);
  });

  async function shutdown() {
    server.close(async () => {
      await closeDb();
      process.exit(0);
    });
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((err) => {
  console.error("Failed to start LeadDesk server:", err);
  process.exit(1);
});

