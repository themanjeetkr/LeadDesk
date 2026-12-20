import { Router } from "express";
import {
  exportLeadsQuerySchema,
  listLeadsQuerySchema,
  loginSchema,
  updateStatusSchema,
  formatZodErrors,
} from "@leaddesk/shared/validation.js";
import { requireAdmin } from "../middleware/auth.js";
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_MS,
  createSessionToken,
  verifyAdminPassword,
} from "../services/auth.js";
import { checkRateLimit } from "../services/rateLimit.js";
import {
  getLeadById,
  getLeadsForExport,
  listLeads,
  serializeLead,
  updateLeadStatus,
} from "../services/leads.js";
import { sendQualifiedWebhook } from "../services/webhook.js";
import { leadsToCsv } from "../utils/csv.js";

const LOGIN_LIMIT = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

/**
 * Admin authentication and lead management routes mounted under /api/admin.
 *
 * @param {object} deps
 * @param {import("mongodb").Db} deps.db
 * @param {object} deps.config
 * @param {typeof fetch} [deps.fetchFn]
 * @param {(ms: number) => Promise<void>} [deps.sleepFn]
 * @param {number[]} [deps.backoffMs]
 * @returns {import("express").Router}
 */
export function createAdminRouter({ db, config, fetchFn, sleepFn, backoffMs }) {
  const router = Router();

  function getCookieOptions() {
    return {
      httpOnly: true,
      secure: config.isProduction,
      sameSite: "strict",
      path: "/",
      maxAge: SESSION_MAX_AGE_MS,
    };
  }

  router.post("/login", async (req, res, next) => {
    try {
      const ip = req.ip || "unknown";
      const rate = await checkRateLimit(db, {
        scope: "admin_login",
        ip,
        limit: LOGIN_LIMIT,
        windowMs: LOGIN_WINDOW_MS,
      });

      if (!rate.allowed) {
        res.set("Retry-After", String(rate.retryAfterSeconds));
        return res.status(429).json({
          error: "Too many login attempts. Please wait and try again.",
        });
      }

      const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
      const parsed = loginSchema.safeParse(body);
      if (!parsed.success) {
        return res.status(401).json({ error: "Invalid credentials" });
      }

      if (!config.adminPassword || !config.sessionSecret) {
        console.error("ADMIN_PASSWORD or SESSION_SECRET is not configured");
        return res.status(500).json({ error: "Server configuration error" });
      }

      const isValid = verifyAdminPassword(parsed.data.password, config.adminPassword);
      if (!isValid) {
        return res.status(401).json({ error: "Invalid credentials" });
      }

      const token = await createSessionToken(config.sessionSecret);
      res.cookie(SESSION_COOKIE_NAME, token, getCookieOptions());
      return res.status(200).json({ ok: true });
    } catch (err) {
      return next(err);
    }
  });

  router.post("/logout", (_req, res) => {
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      secure: config.isProduction,
      sameSite: "strict",
      path: "/",
    });
    return res.status(200).json({ ok: true });
  });

  // Everything below requires a valid signed session cookie.
  router.use(requireAdmin(config));

  router.get("/me", (_req, res) => {
    return res.status(200).json({ authenticated: true });
  });

  router.get("/leads", async (req, res, next) => {
    try {
      const parsed = listLeadsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        return res.status(400).json({
          error: "Invalid query parameters",
          fieldErrors: formatZodErrors(parsed.error),
        });
      }

      const result = await listLeads(db, parsed.data);
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  });

  // Defined before /leads/:id so Express does not treat "export" as a lead ID.
  router.get("/leads/export", async (req, res, next) => {
    try {
      const parsed = exportLeadsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        return res.status(400).json({
          error: "Invalid query parameters",
          fieldErrors: formatZodErrors(parsed.error),
        });
      }

      const leads = await getLeadsForExport(db, parsed.data);
      const csv = leadsToCsv(leads);
      const filename = `leads-${new Date().toISOString().slice(0, 10)}.csv`;

      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      return res.status(200).send(csv);
    } catch (err) {
      return next(err);
    }
  });

  router.patch("/leads/:id", async (req, res, next) => {
    try {
      const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
      const parsed = updateStatusSchema.safeParse(body);
      if (!parsed.success) {
        return res.status(400).json({
          error: "Invalid status value",
          fieldErrors: formatZodErrors(parsed.error),
        });
      }

      const result = await updateLeadStatus(db, req.params.id, parsed.data.status);
      if (!result) {
        return res.status(404).json({ error: "Lead not found" });
      }

      let latestLead = result.lead;

      // Only fire the webhook when transitioning INTO "qualified". Never fail the status update.
      if (result.transitionedToQualified) {
        try {
          const outcome = await sendQualifiedWebhook(db, result.lead, {
            webhookUrl: config.webhookUrl,
            fetchFn,
            sleepFn,
            backoffMs,
          });
          if (!outcome.skipped && outcome.webhook) {
            latestLead = { ...latestLead, webhook: outcome.webhook };
          }
        } catch (err) {
          console.error("Unexpected webhook error:", err);
        }
      }

      return res.status(200).json({ lead: serializeLead(latestLead) });
    } catch (err) {
      return next(err);
    }
  });

  router.post("/leads/:id/retry-webhook", async (req, res, next) => {
    try {
      const lead = await getLeadById(db, req.params.id);
      if (!lead) {
        return res.status(404).json({ error: "Lead not found" });
      }

      if (!config.webhookUrl) {
        return res.status(400).json({ error: "Webhook URL is not configured on the server" });
      }

      const outcome = await sendQualifiedWebhook(db, lead, {
        webhookUrl: config.webhookUrl,
        fetchFn,
        sleepFn,
        backoffMs,
      });

      const updated = outcome.webhook ? { ...lead, webhook: outcome.webhook } : lead;
      return res.status(200).json({ lead: serializeLead(updated) });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

