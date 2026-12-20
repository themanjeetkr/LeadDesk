/**
 * Enforces a fixed-window rate limit stored in MongoDB so limits survive restarts
 * and stay consistent across multiple server instances (no in-memory maps).
 *
 * @param {import("mongodb").Db} db - Active MongoDB database.
 * @param {object} options
 * @param {string} options.scope - Logical bucket name (e.g. "lead_submit", "admin_login").
 * @param {string} options.ip - Client IP address from req.ip.
 * @param {number} options.limit - Maximum allowed requests per window.
 * @param {number} options.windowMs - Window size in milliseconds.
 * @param {Date} [options.now] - Current timestamp (injectable for tests).
 * @returns {Promise<{ allowed: boolean, count: number, retryAfterSeconds: number }>}
 */
export async function checkRateLimit(db, { scope, ip, limit, windowMs, now = new Date() }) {
  const bucketStart = Math.floor(now.getTime() / windowMs) * windowMs;
  const bucketEnd = bucketStart + windowMs;
  const key = `${scope}:${ip}:${bucketStart}`;
  const expiresAt = new Date(bucketEnd);

  const collection = db.collection("rate_limits");
  let doc;

  try {
    doc = await collection.findOneAndUpdate(
      { key },
      {
        $inc: { count: 1 },
        $setOnInsert: { expiresAt },
      },
      { upsert: true, returnDocument: "after" }
    );
  } catch (err) {
    // Two simultaneous requests on a brand-new bucket can race on the unique key; retry once.
    if (err?.code !== 11000) throw err;
    doc = await collection.findOneAndUpdate(
      { key },
      { $inc: { count: 1 } },
      { returnDocument: "after" }
    );
  }

  const count = doc?.count ?? 1;
  const retryAfterSeconds = Math.max(1, Math.ceil((bucketEnd - now.getTime()) / 1000));

  return {
    allowed: count <= limit,
    count,
    retryAfterSeconds,
  };
}

