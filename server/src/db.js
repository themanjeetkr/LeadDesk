import { MongoClient } from "mongodb";

let client;
let dbInstance;

/**
 * Connects to MongoDB once and reuses the driver's internal connection pool.
 * Throws if MONGODB_URI is missing so misconfiguration fails fast at startup.
 *
 * @param {string} mongoUri - MongoDB connection string (Atlas or local).
 * @returns {Promise<import("mongodb").Db>}
 */
export async function connectDb(mongoUri) {
  if (dbInstance) return dbInstance;
  if (!mongoUri) {
    throw new Error("MONGODB_URI is required");
  }

  client = new MongoClient(mongoUri);
  await client.connect();

  // Read the database name from the URI. Local MongoDB URIs often omit it,
  // but the application should still use the same "leaddesk" database.
  const uriWithoutOptions = mongoUri.split("?")[0];
  const protocolIndex = uriWithoutOptions.indexOf("://");
  const hostAndDatabase = uriWithoutOptions.slice(protocolIndex + 3);
  const databaseSeparatorIndex = hostAndDatabase.indexOf("/");
  const databaseName =
    databaseSeparatorIndex >= 0
      ? hostAndDatabase.slice(databaseSeparatorIndex + 1)
      : "";

  dbInstance = client.db(databaseName || "leaddesk");
  return dbInstance;
}

/**
 * Returns the active database instance after connectDb() has run.
 *
 * @returns {import("mongodb").Db}
 */
export function getDb() {
  if (!dbInstance) {
    throw new Error("Database not connected. Call connectDb() first.");
  }
  return dbInstance;
}

/**
 * Closes the shared MongoDB client cleanly during shutdown.
 *
 * @returns {Promise<void>}
 */
export async function closeDb() {
  if (client) {
    await client.close();
    client = undefined;
    dbInstance = undefined;
  }
}

/**
 * Creates all required indexes idempotently on server startup.
 * Safe to run repeatedly; MongoDB skips indexes that already exist.
 *
 * @param {import("mongodb").Db} db - Target MongoDB database.
 * @returns {Promise<void>}
 */
export async function ensureIndexes(db) {
  const leads = db.collection("leads");
  const rateLimits = db.collection("rate_limits");

  // Indexes for duplicate lookup, newest-first sorting, and budget filtering.
  await leads.createIndex({ email: 1 });
  await leads.createIndex({ phone: 1 });
  await leads.createIndex({ createdAt: -1 });
  await leads.createIndex({ budget: 1 });

  // Unique key prevents duplicate rate-limit buckets when requests arrive together.
  await rateLimits.createIndex({ key: 1 }, { unique: true });

  // TTL index: expireAfterSeconds: 0 deletes each bucket right after expiresAt.
  await rateLimits.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
}

