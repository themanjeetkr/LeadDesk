import { Router } from "express";
import { leadFormSchema, formatZodErrors } from "@leaddesk/shared/validation.js";
import { checkRateLimit } from "../services/rateLimit.js";
import { submitLead } from "../services/leads.js";

const LEAD_LIMIT = 5;
const LEAD_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const SUCCESS_MESSAGE = "Thanks! We've received your enquiry and will get back to you soon.";

/**
 * Public lead submission routes.
 * Execution order on POST /api/leads: rate limit -> honeypot -> validation -> dedupe/insert.
 *
 * @param {object} deps
 * @param {import("mongodb").Db} deps.db
 * @returns {import("express").Router}
 */
export function createLeadsRouter({ db }) {
  const router = Router();

  router.post("/", async (req, res, next) => {
    try {
      const ip = req.ip || "unknown";

      // 1. Rate limit first so bots cannot spam validation/DB writes.
      const rate = await checkRateLimit(db, {
        scope: "lead_submit",
        ip,
        limit: LEAD_LIMIT,
        windowMs: LEAD_WINDOW_MS,
      });

      if (!rate.allowed) {
        res.set("Retry-After", String(rate.retryAfterSeconds));
        return res.status(429).json({
          error: "Too many submissions from your network. Please try again later.",
        });
      }

      const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};

      // 2. Honeypot: pretend everything worked so bots do not adapt.
      if (typeof body.website === "string" && body.website.trim().length > 0) {
        return res.status(200).json({ ok: true, message: SUCCESS_MESSAGE });
      }

      // 3. Re-validate server-side using the exact same zod schema as the client.
      const parsed = leadFormSchema.safeParse(body);
      if (!parsed.success) {
        return res.status(400).json({
          error: "Please fix the highlighted fields.",
          fieldErrors: formatZodErrors(parsed.error),
        });
      }

      // 4. Deduplicate within 24h (update) or insert a fresh lead; return identical response.
      const { website: _ignored, ...leadData } = parsed.data;
      await submitLead(db, leadData, { ip });

      return res.status(200).json({ ok: true, message: SUCCESS_MESSAGE });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

