import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { createLeadsRouter } from "./routes/leads.js";
import { createAdminRouter } from "./routes/admin.js";
import { createCronRouter } from "./routes/cron.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_CLIENT_DIST = path.resolve(__dirname, "../../client/dist");

/**
 * Builds the configured Express application without opening a port or DB connection,
 * making it easy to reuse in both production startup and Supertest integration tests.
 *
 * @param {object} deps
 * @param {import("mongodb").Db} deps.db
 * @param {object} deps.config
 * @param {typeof fetch} [deps.fetchFn]
 * @param {(ms: number) => Promise<void>} [deps.sleepFn]
 * @param {number[]} [deps.backoffMs]
 * @param {() => Date} [deps.nowFn]
 * @param {string} [deps.clientDistPath]
 * @returns {import("express").Express}
 */
export function createApp({
  db,
  config,
  fetchFn,
  sleepFn,
  backoffMs,
  nowFn,
  clientDistPath = DEFAULT_CLIENT_DIST,
}) {
  const app = express();

  // Trust the single reverse proxy hop (e.g. Render) so req.ip reflects the real client IP.
  app.set("trust proxy", 1);

  app.use(helmet());
  app.use(express.json({ limit: "10kb" }));
  app.use(cookieParser());

  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  app.get("/api/health", (_req, res) => {
    res.status(200).json({ ok: true });
  });

  app.use("/api/leads", createLeadsRouter({ db }));
  app.use("/api/admin", createAdminRouter({ db, config, fetchFn, sleepFn, backoffMs }));
  app.use("/api/cron", createCronRouter({ db, config, nowFn }));

  // Return JSON 404 for unknown API endpoints instead of serving the React HTML shell.
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // Serve the built Vite frontend whenever it exists. This prevents a missing or
  // stale NODE_ENV setting from returning "Cannot GET /" after a successful build.
  if (fs.existsSync(clientDistPath)) {
    app.use(express.static(clientDistPath, {
      index: false,
      setHeaders(res, filePath) {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.set("Cache-Control", "public, max-age=31536000, immutable");
        } else {
          res.set("Cache-Control", "no-cache");
        }
      },
    }));
    app.get("*", (_req, res) => {
      res.set("Cache-Control", "no-cache");
      res.sendFile(path.join(clientDistPath, "index.html"));
    });
  }

  // Centralized error handler: log details server-side, send generic message to clients.
  app.use((err, _req, res, _next) => {
    if (err?.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Invalid JSON payload" });
    }
    if (err?.type === "entity.too.large") {
      return res.status(413).json({ error: "Payload too large" });
    }
    console.error("Unhandled server error:", err);
    return res.status(500).json({ error: "Internal server error" });
  });

  return app;
}

