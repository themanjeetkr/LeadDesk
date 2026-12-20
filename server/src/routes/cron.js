import { Router } from "express";
import { safeEqual } from "../services/auth.js";
import { getDailySummary } from "../services/leads.js";

/**
 * Scheduled job routes protected by the x-cron-secret header.
 *
 * @param {object} deps
 * @param {import("mongodb").Db} deps.db
 * @param {object} deps.config
 * @param {() => Date} [deps.nowFn] - Injectable clock for tests.
 * @returns {import("express").Router}
 */
export function createCronRouter({ db, config, nowFn = () => new Date() }) {
  const router = Router();

  router.get("/daily", async (req, res, next) => {
    try {
      const providedSecret = req.get("x-cron-secret") || "";
      if (!config.cronSecret || !safeEqual(providedSecret, config.cronSecret)) {
        return res.status(401).json({ error: "Unauthorized" });
      }

      const summary = await getDailySummary(db, nowFn());
      return res.status(200).json(summary);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

