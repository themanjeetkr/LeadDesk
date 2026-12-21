import { getConfig } from "./config.js";
import { closeDb, connectDb, ensureIndexes } from "./db.js";
import { createApp } from "./app.js";

/**
 * Boots the LeadDesk server: connects to MongoDB, ensures required indexes exist,
 * and starts listening for HTTP requests.
 */
async function start() {
  const config = getConfig();

  if (config.isProduction) {
    const requiredVariables = [
      ["MONGODB_URI", config.mongoUri],
      ["ADMIN_PASSWORD", config.adminPassword],
      ["SESSION_SECRET", config.sessionSecret],
      ["CRON_SECRET", config.cronSecret],
    ];
    const missingVariables = requiredVariables
      .filter(([, value]) => !value)
      .map(([name]) => name);

    if (missingVariables.length > 0) {
      throw new Error(`Missing required environment variables: ${missingVariables.join(", ")}`);
    }
    if (!/^mongodb(?:\+srv)?:\/\//.test(config.mongoUri)) {
      throw new Error("MONGODB_URI must be a valid mongodb:// or mongodb+srv:// connection string");
    }
    if (config.adminPassword.length < 8) {
      throw new Error("ADMIN_PASSWORD must contain at least 8 characters");
    }
    if (config.sessionSecret.length < 32) {
      throw new Error("SESSION_SECRET must contain at least 32 characters");
    }
    if (config.cronSecret.length < 16) {
      throw new Error("CRON_SECRET must contain at least 16 characters");
    }
  }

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

