const FORMULA_PREFIX = /^[=+\-@]/;

/**
 * Protects spreadsheet users against CSV formula injection (DDE / formula execution)
 * by prefixing cells that start with =, +, -, or @ with a leading single quote.
 *
 * @param {unknown} value - Raw cell value.
 * @returns {string}
 */
export function neutralizeFormula(value) {
  const str = value == null ? "" : String(value);
  return FORMULA_PREFIX.test(str) ? `'${str}` : str;
}

/**
 * Formats a single CSV cell with formula-injection protection and RFC 4180 escaping.
 *
 * @param {unknown} value - Raw cell value.
 * @returns {string}
 */
export function csvCell(value) {
  const safe = neutralizeFormula(value);
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Converts an array of lead documents into a CSV string ready for download.
 *
 * @param {Array<object>} leads - Lead documents from MongoDB.
 * @returns {string}
 */
export function leadsToCsv(leads) {
  const headers = [
    "id",
    "name",
    "email",
    "phone",
    "company",
    "budget",
    "message",
    "status",
    "submissionCount",
    "createdAt",
    "lastSubmittedAt",
  ];

  const lines = [headers.join(",")];

  for (const lead of leads) {
    const row = [
      lead._id?.toString?.() ?? lead.id ?? "",
      lead.name,
      lead.email,
      lead.phone,
      lead.company,
      lead.budget,
      lead.message,
      lead.status,
      lead.submissionCount ?? 1,
      lead.createdAt ? new Date(lead.createdAt).toISOString() : "",
      lead.lastSubmittedAt ? new Date(lead.lastSubmittedAt).toISOString() : "",
    ];
    lines.push(row.map(csvCell).join(","));
  }

  return lines.join("\r\n");
}

