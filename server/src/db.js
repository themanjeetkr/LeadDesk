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
  // Use the database name from the URI path; falls back to "leaddesk" if omitted.
  dbInstance = client.db();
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

  await Promise.all([
    leads.createIndex({ email: 1 }),
    leads.createIndex({ phone: 1 }),
    leads.createIndex({ createdAt: -1 }),
    leads.createIndex({ budget: 1 }),
    // Unique key prevents duplicate bucket documents under concurrent requests.
    rateLimits.createIndex({ key: 1 }, { unique: true }),
    // expireAfterSeconds: 0 tells MongoDB to delete docs once expiresAt passes.
    rateLimits.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
}

