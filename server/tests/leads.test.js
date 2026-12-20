import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import { MongoClient } from "mongodb";
import request from "supertest";
import { ensureIndexes } from "../src/db.js";
import { submitLead, updateLeadStatus } from "../src/services/leads.js";
import { checkRateLimit } from "../src/services/rateLimit.js";
import { csvCell, leadsToCsv } from "../src/utils/csv.js";
import { createApp } from "../src/app.js";

let mongoServer;
let client;
let db;
let app;

const testConfig = {
  adminPassword: "super-secret-password",
  sessionSecret: "test-session-secret-that-is-long-enough-1234",
  webhookUrl: "",
  cronSecret: "test-cron-secret",
  nodeEnv: "test",
  isProduction: false,
  port: 0,
};

const baseLead = {
  name: "Vikram Nair",
  email: "vikram@example.com",
  phone: "9876543210",
  company: "Nair Labs",
  budget: "2L-10L",
  message: "Looking for a lead management setup for our team.",
};

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  client = new MongoClient(mongoServer.getUri());
  await client.connect();
  db = client.db("leaddesk_test");
  await ensureIndexes(db);
  app = createApp({ db, config: testConfig });
});

beforeEach(async () => {
  await db.collection("leads").deleteMany({});
  await db.collection("rate_limits").deleteMany({});
});

afterAll(async () => {
  await client?.close();
  await mongoServer?.stop();
});

describe("leads service and public API", () => {
  it("updates an existing lead on duplicate email or phone within 24 hours", async () => {
    const t0 = new Date("2026-12-19T10:00:00.000Z");
    const t1 = new Date("2026-12-19T22:00:00.000Z");

    const first = await submitLead(db, baseLead, { ip: "1.1.1.1", now: t0 });
    expect(first.action).toBe("inserted");

    const second = await submitLead(
      db,
      {
        ...baseLead,
        email: "other@example.com", // matches by phone within 24h
        company: "Nair Labs Updated",
        message: "Updated enquiry message sent twelve hours later.",
      },
      { ip: "1.1.1.1", now: t1 }
    );

    expect(second.action).toBe("updated");
    const all = await db.collection("leads").find({}).toArray();
    expect(all).toHaveLength(1);
    expect(all[0].company).toBe("Nair Labs Updated");
    expect(all[0].submissionCount).toBe(2);
    expect(all[0].lastSubmittedAt.toISOString()).toBe(t1.toISOString());
  });

  it("creates a new lead when the same email/phone submits after 24 hours", async () => {
    const t0 = new Date("2026-12-18T10:00:00.000Z");
    const t1 = new Date("2026-12-19T11:00:00.000Z"); // 25 hours later

    await submitLead(db, baseLead, { ip: "1.1.1.1", now: t0 });
    const second = await submitLead(db, baseLead, { ip: "1.1.1.1", now: t1 });

    expect(second.action).toBe("inserted");
    const count = await db.collection("leads").countDocuments();
    expect(count).toBe(2);
  });

  it("allows 5 submissions per IP per hour and blocks the 6th with 429 + Retry-After", async () => {
    for (let i = 0; i < 5; i += 1) {
      const res = await request(app)
        .post("/api/leads")
        .set("X-Forwarded-For", "203.0.113.10")
        .send({ ...baseLead, email: `lead${i}@example.com`, phone: `987654321${i}` });
      expect(res.status).toBe(200);
    }

    const blocked = await request(app)
      .post("/api/leads")
      .set("X-Forwarded-For", "203.0.113.10")
      .send({ ...baseLead, email: "lead6@example.com", phone: "9876543299" });

    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
  });

  it("returns fake 200 and saves nothing when the honeypot field is filled", async () => {
    const res = await request(app)
      .post("/api/leads")
      .send({ ...baseLead, website: "https://spam.example" });

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(await db.collection("leads").countDocuments()).toBe(0);
  });

  it("rejects invalid payloads on POST /api/leads with 400 and fieldErrors", async () => {
    const res = await request(app)
      .post("/api/leads")
      .send({ ...baseLead, email: "bad", phone: 1234567890 });

    expect(res.status).toBe(400);
    expect(res.body.fieldErrors.email).toBeDefined();
    expect(res.body.fieldErrors.phone).toBeDefined();
  });

  it("tracks statusHistory when status changes", async () => {
    const { lead } = await submitLead(db, baseLead, { ip: "1.1.1.1" });
    const firstUpdate = await updateLeadStatus(db, lead._id.toString(), "contacted");
    expect(firstUpdate.transitionedToQualified).toBe(false);
    expect(firstUpdate.lead.statusHistory).toHaveLength(2);

    const sameUpdate = await updateLeadStatus(db, lead._id.toString(), "contacted");
    expect(sameUpdate.lead.statusHistory).toHaveLength(2);
  });

  it("rate limit helper resets in the next time bucket", async () => {
    const start = new Date("2026-12-19T10:00:00.000Z");
    const nextHour = new Date("2026-12-19T11:00:00.000Z");

    for (let i = 0; i < 5; i += 1) {
      const r = await checkRateLimit(db, {
        scope: "lead_submit",
        ip: "10.0.0.1",
        limit: 5,
        windowMs: 3600000,
        now: start,
      });
      expect(r.allowed).toBe(true);
    }

    const blocked = await checkRateLimit(db, {
      scope: "lead_submit",
      ip: "10.0.0.1",
      limit: 5,
      windowMs: 3600000,
      now: start,
    });
    expect(blocked.allowed).toBe(false);

    const reset = await checkRateLimit(db, {
      scope: "lead_submit",
      ip: "10.0.0.1",
      limit: 5,
      windowMs: 3600000,
      now: nextHour,
    });
    expect(reset.allowed).toBe(true);
  });

  it("escapes CSV cells and prevents formula injection", () => {
    expect(csvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(csvCell("+cmd|' /C calc'")).toBe("'+cmd|' /C calc'");
    expect(csvCell("-1+1")).toBe("'-1+1");
    expect(csvCell("@evil")).toBe("'@evil");
    expect(csvCell('Hello, "World"')).toBe('"Hello, ""World"""');

    const csv = leadsToCsv([
      {
        _id: "abc",
        ...baseLead,
        name: "=HYPERLINK('http://evil')",
        status: "new",
        submissionCount: 1,
        createdAt: new Date("2026-12-19T00:00:00.000Z"),
        lastSubmittedAt: new Date("2026-12-19T00:00:00.000Z"),
      },
    ]);
    expect(csv).toContain("status,submissionCount,createdAt");
    expect(csv).toContain("'=HYPERLINK");
  });
});

