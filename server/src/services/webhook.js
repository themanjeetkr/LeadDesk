const DELAYS_MS = [1000, 2000, 4000];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Sends the "lead.qualified" webhook with up to 3 attempts, 5s timeout per attempt,
 * and exponential backoff (1s, 2s, 4s). Records the outcome on the lead document
 * and never throws on delivery failure so status updates always succeed.
 *
 * @param {import("mongodb").Db} db - Active MongoDB database.
 * @param {object} lead - Lead document that transitioned to "qualified".
 * @param {object} options
 * @param {string} options.webhookUrl - Target endpoint URL (skipped silently when empty).
 * @param {typeof fetch} [options.fetchFn] - Fetch implementation (injectable for tests).
 * @param {number} [options.timeoutMs] - Per-attempt AbortController timeout in ms.
 * @param {number[]} [options.backoffMs] - Delay schedule between failed attempts.
 * @param {number} [options.maxAttempts] - Maximum delivery attempts.
 * @param {(ms: number) => Promise<void>} [options.sleepFn] - Sleep helper (injectable for tests).
 * @returns {Promise<{ skipped: boolean, webhook?: object }>}
 */
export async function sendQualifiedWebhook(
  db,
  lead,
  {
    webhookUrl,
    fetchFn = fetch,
    timeoutMs = 5000,
    backoffMs = DELAYS_MS,
    maxAttempts = 3,
    sleepFn = sleep,
  }
) {
  if (!webhookUrl) {
    return { skipped: true };
  }

  const payload = {
    event: "lead.qualified",
    lead: {
      id: lead._id.toString(),
      name: lead.name,
      email: lead.email,
      phone: lead.phone,
      company: lead.company,
      budget: lead.budget,
      qualifiedAt: new Date().toISOString(),
    },
  };

  let attempts = 0;
  let lastError = null;
  let status = "failed";

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    attempts = attempt;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchFn(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (response.ok) {
        status = "sent";
        lastError = null;
        break;
      }

      lastError = `HTTP ${response.status}`;
    } catch (err) {
      if (err?.name === "AbortError") {
        lastError = `Request timed out after ${timeoutMs}ms`;
      } else {
        lastError = err?.message || "Webhook error";
      }
    } finally {
      clearTimeout(timer);
    }

    // Wait before retrying (no wait after the final failed attempt).
    if (attempt < maxAttempts) {
      await sleepFn(backoffMs[attempt - 1] ?? 4000);
    }
  }

  const webhook = {
    status,
    attempts,
    lastError,
    lastAttemptAt: new Date(),
  };

  await db.collection("leads").updateOne(
    { _id: lead._id },
    { $set: { webhook, updatedAt: new Date() } }
  );

  return { skipped: false, webhook };
}

