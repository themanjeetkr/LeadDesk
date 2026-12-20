import "dotenv/config";

/**
 * Reads runtime configuration from environment variables in one place
 * so no other module scatters raw process.env lookups across the codebase.
 */
export function getConfig() {
  return {
    mongoUri: process.env.MONGODB_URI || "",
    adminPassword: process.env.ADMIN_PASSWORD || "",
    sessionSecret: process.env.SESSION_SECRET || "",
    webhookUrl: process.env.WEBHOOK_URL || "",
    cronSecret: process.env.CRON_SECRET || "",
    nodeEnv: process.env.NODE_ENV || "development",
    isProduction: process.env.NODE_ENV === "production",
    port: Number(process.env.PORT) || 4000,
  };
}

