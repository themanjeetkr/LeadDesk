import { SESSION_COOKIE_NAME, verifySessionToken } from "../services/auth.js";

/**
 * Express middleware that protects /api/admin/* endpoints by verifying the
 * signed httpOnly session cookie. Returns 401 JSON when missing or invalid.
 *
 * @param {{ sessionSecret: string }} config
 * @returns {import("express").RequestHandler}
 */
export function requireAdmin(config) {
  return async (req, res, next) => {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    const payload = await verifySessionToken(token, config.sessionSecret);

    if (!payload) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    req.admin = payload;
    return next();
  };
}

