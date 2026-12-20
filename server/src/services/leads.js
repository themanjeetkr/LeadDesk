import { ObjectId } from "mongodb";
import { BUDGET_OPTIONS, LEAD_STATUSES, escapeRegex } from "@leaddesk/shared/validation.js";
import { getYesterdayKolkataRange } from "../utils/dates.js";

export const DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * Serializes a MongoDB lead document into a plain JSON-safe object for API responses.
 *
 * @param {object} doc - Raw lead document.
 * @returns {object}
 */
export function serializeLead(doc) {
  return {
    id: doc._id.toString(),
    name: doc.name,
    email: doc.email,
    phone: doc.phone,
    company: doc.company,
    budget: doc.budget,
    message: doc.message,
    status: doc.status,
    statusHistory: (doc.statusHistory || []).map((entry) => ({
      status: entry.status,
      changedAt: entry.changedAt instanceof Date ? entry.changedAt.toISOString() : entry.changedAt,
    })),
    submissionCount: doc.submissionCount ?? 1,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : doc.updatedAt,
    lastSubmittedAt:
      doc.lastSubmittedAt instanceof Date ? doc.lastSubmittedAt.toISOString() : doc.lastSubmittedAt,
    webhook: doc.webhook || {
      status: "none",
      attempts: 0,
      lastError: null,
      lastAttemptAt: null,
    },
  };
}

/**
 * Builds the MongoDB filter shared by both the admin table query and CSV export
 * so exported rows always match what the user currently sees.
 *
 * @param {{ search?: string, budget?: string }} filters
 * @returns {object}
 */
export function buildLeadFilter({ search = "", budget = "" } = {}) {
  const filter = {};

  if (budget) {
    filter.budget = budget;
  }

  const trimmedSearch = search.trim();
  if (trimmedSearch) {
    const regex = new RegExp(escapeRegex(trimmedSearch), "i");
    filter.$or = [{ name: regex }, { email: regex }, { phone: regex }];
  }

  return filter;
}

/**
 * Saves a validated lead enquiry.
 * If another submission with the same email OR phone arrived within the past 24 hours,
 * updates that record and increments submissionCount instead of creating a duplicate.
 *
 * @param {import("mongodb").Db} db - Active MongoDB database.
 * @param {object} data - Validated lead payload from leadFormSchema.
 * @param {object} options
 * @param {string} options.ip - Submitter IP address.
 * @param {Date} [options.now] - Current timestamp (injectable for tests).
 * @returns {Promise<{ action: "updated" | "inserted", lead: object }>}
 */
export async function submitLead(db, data, { ip, now = new Date() }) {
  const leads = db.collection("leads");
  const cutoff = new Date(now.getTime() - DUPLICATE_WINDOW_MS);

  const existing = await leads.findOneAndUpdate(
    {
      $or: [{ email: data.email }, { phone: data.phone }],
      lastSubmittedAt: { $gte: cutoff },
    },
    {
      $set: {
        name: data.name,
        company: data.company,
        budget: data.budget,
        message: data.message,
        updatedAt: now,
        lastSubmittedAt: now,
      },
      $inc: { submissionCount: 1 },
    },
    {
      sort: { lastSubmittedAt: -1 },
      returnDocument: "after",
    }
  );

  if (existing) {
    return { action: "updated", lead: existing };
  }

  const newLead = {
    name: data.name,
    email: data.email,
    phone: data.phone,
    company: data.company,
    budget: data.budget,
    message: data.message,
    status: "new",
    statusHistory: [{ status: "new", changedAt: now }],
    ip,
    createdAt: now,
    updatedAt: now,
    lastSubmittedAt: now,
    submissionCount: 1,
    webhook: {
      status: "none",
      attempts: 0,
      lastError: null,
      lastAttemptAt: null,
    },
  };

  const result = await leads.insertOne(newLead);
  return { action: "inserted", lead: { ...newLead, _id: result.insertedId } };
}

/**
 * Returns a paginated list of leads ordered newest first.
 *
 * @param {import("mongodb").Db} db - Active MongoDB database.
 * @param {{ page: number, limit: number, search?: string, budget?: string }} params
 * @returns {Promise<{ items: object[], total: number, page: number, limit: number, totalPages: number }>}
 */
export async function listLeads(db, { page = 1, limit = 20, search = "", budget = "" }) {
  const leads = db.collection("leads");
  const filter = buildLeadFilter({ search, budget });
  const skip = (page - 1) * limit;

  const [docs, total] = await Promise.all([
    leads.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
    leads.countDocuments(filter),
  ]);

  return {
    items: docs.map(serializeLead),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

/**
 * Returns all leads matching the current search/budget filters (no pagination) for CSV export.
 *
 * @param {import("mongodb").Db} db - Active MongoDB database.
 * @param {{ search?: string, budget?: string }} filters
 * @returns {Promise<object[]>}
 */
export async function getLeadsForExport(db, { search = "", budget = "" }) {
  const filter = buildLeadFilter({ search, budget });
  return db.collection("leads").find(filter).sort({ createdAt: -1 }).toArray();
}

/**
 * Fetches a single lead by string ObjectId, returning null if invalid or missing.
 *
 * @param {import("mongodb").Db} db - Active MongoDB database.
 * @param {string} id - MongoDB ObjectId hex string.
 * @returns {Promise<object | null>}
 */
export async function getLeadById(db, id) {
  if (!ObjectId.isValid(id)) return null;
  return db.collection("leads").findOne({ _id: new ObjectId(id) });
}

/**
 * Updates a lead's status and appends an entry to statusHistory only when the status changes.
 * Returns whether the change transitioned into "qualified" so the route knows to fire the webhook.
 *
 * @param {import("mongodb").Db} db - Active MongoDB database.
 * @param {string} id - Lead ObjectId string.
 * @param {string} newStatus - Validated target status.
 * @param {Date} [now] - Current timestamp (injectable for tests).
 * @returns {Promise<{ lead: object, transitionedToQualified: boolean } | null>}
 */
export async function updateLeadStatus(db, id, newStatus, now = new Date()) {
  if (!ObjectId.isValid(id)) return null;
  const leads = db.collection("leads");
  const objectId = new ObjectId(id);

  const existing = await leads.findOne({ _id: objectId });
  if (!existing) return null;

  if (existing.status === newStatus) {
    return { lead: existing, transitionedToQualified: false };
  }

  const updated = await leads.findOneAndUpdate(
    { _id: objectId },
    {
      $set: { status: newStatus, updatedAt: now },
      $push: { statusHistory: { status: newStatus, changedAt: now } },
    },
    { returnDocument: "after" }
  );

  return {
    lead: updated,
    transitionedToQualified: newStatus === "qualified",
  };
}

/**
 * Aggregates yesterday's lead counts (Asia/Kolkata day boundaries) by status and budget.
 *
 * @param {import("mongodb").Db} db - Active MongoDB database.
 * @param {Date} [now] - Reference time (injectable for tests).
 * @returns {Promise<{ date: string, total: number, byStatus: object, byBudget: object }>}
 */
export async function getDailySummary(db, now = new Date()) {
  const { date, start, end } = getYesterdayKolkataRange(now);

  const [facet] = await db
    .collection("leads")
    .aggregate([
      { $match: { createdAt: { $gte: start, $lt: end } } },
      {
        $facet: {
          total: [{ $count: "count" }],
          byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          byBudget: [{ $group: { _id: "$budget", count: { $sum: 1 } } }],
        },
      },
    ])
    .toArray();

  const byStatus = Object.fromEntries(LEAD_STATUSES.map((s) => [s, 0]));
  for (const row of facet?.byStatus || []) {
    if (row._id in byStatus) byStatus[row._id] = row.count;
  }

  const byBudget = Object.fromEntries(BUDGET_OPTIONS.map((b) => [b, 0]));
  for (const row of facet?.byBudget || []) {
    if (row._id in byBudget) byBudget[row._id] = row.count;
  }

  return {
    date,
    total: facet?.total?.[0]?.count ?? 0,
    byStatus,
    byBudget,
  };
}

