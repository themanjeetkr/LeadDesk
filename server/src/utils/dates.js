const IST_TIMEZONE = "Asia/Kolkata";

/**
 * Computes yesterday's calendar date range (00:00:00 to next day 00:00:00)
 * in Asia/Kolkata time (UTC+05:30, no daylight saving time).
 *
 * @param {Date} [now] - Reference time (injectable for tests).
 * @returns {{ date: string, start: Date, end: Date }}
 */
export function getYesterdayKolkataRange(now = new Date()) {
  // en-CA formats reliably as YYYY-MM-DD in the requested timezone.
  const todayIst = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  const [year, month, day] = todayIst.split("-").map(Number);
  const yesterdayIst = new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);

  return {
    date: yesterdayIst,
    start: new Date(`${yesterdayIst}T00:00:00.000+05:30`),
    end: new Date(`${todayIst}T00:00:00.000+05:30`),
  };
}

