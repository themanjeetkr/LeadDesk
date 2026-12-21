import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import { MongoClient } from "mongodb";
import request from "supertest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ensureIndexes } from "../src/db.js";
import { createApp } from "../src/app.js";
import { submitLead } from "../src/services/leads.js";
import { sendQualifiedWebhook } from "../src/services/webhook.js";

let mongoServer;
let client;
let db;

const config = {
  adminPassword: "admin-password-123",
  sessionSecret: "session-secret-for-auth-tests-at-least-32-chars",
  webhookUrl: "",
  cronSecret: "cron-secret-123",
  nodeEnv: "test",
  isProduction: false,
  port: 0,
};

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  client = new MongoClient(mongoServer.getUri());
  await client.connect();
  db = client.db("leaddesk_automation_test");
  await ensureIndexes(db);
});

beforeEach(async () => {
  await db.collection("leads").deleteMany({});
  await db.collection("rate_limits").deleteMany({});
});

afterAll(async () => {
  await client?.close();
  await mongoServer?.stop();
});

describe("admin auth", () => {
  it("protects /api/admin/* with 401 when unauthenticated", async () => {
    const app = createApp({ db, config });
    const res = await request(app).get("/api/admin/leads");
    expect(res.status).toBe(401);
  });

  it("logs in with correct password, sets httpOnly cookie, and allows access", async () => {
    const app = createApp({ db, config });

    const badLogin = await request(app).post("/api/admin/login").send({ password: "wrong" });
    expect(badLogin.status).toBe(401);
    expect(badLogin.body.error).toBe("Invalid credentials");

    const loginRes = await request(app)
      .post("/api/admin/login")
      .send({ password: config.adminPassword });

    expect(loginRes.status).toBe(200);
    const cookie = loginRes.headers["set-cookie"][0];
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");

    const meRes = await request(app).get("/api/admin/me").set("Cookie", cookie);
    expect(meRes.status).toBe(200);
  });

  it("rate limits login attempts to 5 per IP per 15 minutes", async () => {
    const app = createApp({ db, config });
    for (let i = 0; i < 5; i += 1) {
      const res = await request(app)
        .post("/api/admin/login")
        .set("X-Forwarded-For", "198.51.100.5")
        .send({ password: "wrong" });
      expect(res.status).toBe(401);
    }

    const blocked = await request(app)
      .post("/api/admin/login")
      .set("X-Forwarded-For", "198.51.100.5")
      .send({ password: config.adminPassword });
    expect(blocked.status).toBe(429);
  });
});

describe("webhook automation", () => {
  const sampleLead = {
    name: "Meera Iyer",
    email: "meera@example.com",
    phone: "9876500001",
    company: "Iyer Studio",
    budget: "10L+",
    message: "Need enterprise CRM automation for sales team.",
  };

  it("retries up to 3 times and records failed webhook without throwing", async () => {
    const { lead } = await submitLead(db, sampleLead, { ip: "1.1.1.1" });
    const failingFetch = vi.fn().mockResolvedValue({ ok: false, status: 502 });
    const sleeps = [];

    const outcome = await sendQualifiedWebhook(db, lead, {
      webhookUrl: "https://hooks.example.com/lead",
      fetchFn: failingFetch,
      backoffMs: [1000, 2000, 4000],
      sleepFn: async (ms) => sleeps.push(ms),
    });

    expect(failingFetch).toHaveBeenCalledTimes(3);
    expect(sleeps).toEqual([1000, 2000]);
    expect(outcome.webhook.status).toBe("failed");
    expect(outcome.webhook.attempts).toBe(3);
    expect(outcome.webhook.lastError).toBe("HTTP 502");
  });

  it("skips silently when WEBHOOK_URL is unset", async () => {
    const { lead } = await submitLead(db, sampleLead, { ip: "1.1.1.1" });
    const outcome = await sendQualifiedWebhook(db, lead, { webhookUrl: "" });
    expect(outcome.skipped).toBe(true);
  });
});

describe("daily cron endpoint", () => {
  it("enforces x-cron-secret and summarizes yesterday in Asia/Kolkata time", async () => {
    // Reference: 2026-12-20 09:00 IST -> yesterday is 2026-12-19 (2026-12-18T18:30Z to 2026-12-19T18:30Z)
    const now = new Date("2026-12-20T03:30:00.000Z");

    await submitLead(
      db,
      {
        name: "Yesterday Early",
        email: "y1@example.com",
        phone: "9876500010",
        company: "Co A",
        budget: "Under 50k",
        message: "Enquiry submitted right after IST midnight.",
      },
      { ip: "1.1.1.1", now: new Date("2026-12-18T19:00:00.000Z") } // 2026-12-19 00:30 IST
    );

    await submitLead(
      db,
      {
        name: "Today Lead",
        email: "t1@example.com",
        phone: "9876500011",
        company: "Co B",
        budget: "10L+",
        message: "Enquiry submitted today in IST timezone.",
      },
      { ip: "1.1.1.1", now: new Date("2026-12-19T19:00:00.000Z") } // 2026-12-20 00:30 IST
    );

    const app = createApp({ db, config, nowFn: () => now });

    const unauth = await request(app).get("/api/cron/daily");
    expect(unauth.status).toBe(401);

    const res = await request(app)
      .get("/api/cron/daily")
      .set("x-cron-secret", config.cronSecret);

    expect(res.status).toBe(200);
    expect(res.body.date).toBe("2026-12-19");
    expect(res.body.total).toBe(1);
    expect(res.body.byStatus.new).toBe(1);
    expect(res.body.byBudget["Under 50k"]).toBe(1);
    expect(res.body.byBudget["10L+"]).toBe(0);
  });
});

describe("production static fallback", () => {
  it("serves the SPA when the built client directory exists", async () => {
    const distDir = fs.mkdtempSync(path.join(os.tmpdir(), "leaddesk-dist-"));
    fs.writeFileSync(path.join(distDir, "index.html"), "<!doctype html><title>LeadDesk</title>");

    const app = createApp({ db, config: { ...config, isProduction: false }, clientDistPath: distDir });

    const root = await request(app).get("/");
    expect(root.status).toBe(200);
    expect(root.text).toContain("LeadDesk");
    expect(root.headers["cache-control"]).toContain("no-cache");

    const spaRoute = await request(app).get("/admin");
    expect(spaRoute.status).toBe(200);

    fs.rmSync(distDir, { recursive: true, force: true });
  });

  it("marks API responses as non-cacheable", async () => {
    const app = createApp({ db, config });
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toContain("no-store");
  });
});

