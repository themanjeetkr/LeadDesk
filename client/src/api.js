/**
 * Thin fetch wrapper that sends cookies, parses JSON safely, and returns
 * { ok, status, data } so callers can handle 400/401/429 explicitly.
 *
 * @param {string} url - Relative /api URL.
 * @param {RequestInit} [options]
 * @returns {Promise<{ ok: boolean, status: number, data: any }>}
 */
export async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
    ...options,
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  return { ok: response.ok, status: response.status, data };
}

