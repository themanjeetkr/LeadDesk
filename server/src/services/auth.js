import crypto from "node:crypto";
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE_NAME = "leaddesk_session";
export const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000; // 8 hours

/**
 * Compares two secrets in constant time by hashing both with SHA-256 first.
 * Hashing guarantees equal buffer lengths so timingSafeEqual never throws or leaks length.
 *
 * @param {string} provided - Secret supplied by the caller.
 * @param {string} expected - Secret configured on the server.
 * @returns {boolean}
 */
export function safeEqual(provided, expected) {
  if (typeof provided !== "string" || typeof expected !== "string") return false;
  if (!provided || !expected) return false;

  const providedHash = crypto.createHash("sha256").update(provided).digest();
  const expectedHash = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(providedHash, expectedHash);
}

/**
 * Checks the submitted admin password against the configured ADMIN_PASSWORD.
 *
 * @param {string} password - Password entered on the login form.
 * @param {string} expectedPassword - ADMIN_PASSWORD env value.
 * @returns {boolean}
 */
export function verifyAdminPassword(password, expectedPassword) {
  return safeEqual(password, expectedPassword);
}

/**
 * Signs an HS256 JWT stored in an httpOnly cookie for admin sessions.
 *
 * @param {string} secret - SESSION_SECRET env value.
 * @returns {Promise<string>}
 */
export async function createSessionToken(secret) {
  const key = new TextEncoder().encode(secret);
  return new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("8h")
    .sign(key);
}

/**
 * Verifies an admin session JWT and returns its payload, or null when invalid/expired.
 *
 * @param {string} token - Raw JWT cookie value.
 * @param {string} secret - SESSION_SECRET env value.
 * @returns {Promise<object | null>}
 */
export async function verifySessionToken(token, secret) {
  if (!token || !secret) return null;
  try {
    const key = new TextEncoder().encode(secret);
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    return payload.role === "admin" ? payload : null;
  } catch {
    return null;
  }
}

