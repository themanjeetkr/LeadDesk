import { z } from "zod";

export const BUDGET_OPTIONS = ["Under 50k", "50k-2L", "2L-10L", "10L+"];
export const LEAD_STATUSES = ["new", "contacted", "qualified", "lost"];

/**
 * Strips common formatting characters and an optional Indian +91 or leading 0 prefix.
 * Returns the cleaned string so zod can enforce the exact 10-digit [6-9] rule.
 *
 * @param {string} raw - Phone number entered by the user.
 * @returns {string}
 */
export function normalizePhone(raw) {
  const cleaned = raw.trim().replace(/[\s()-]/g, "");
  if (cleaned.startsWith("+91")) {
    return cleaned.slice(3);
  }
  // Only strip a single leading 0 when it makes an 11-digit Indian number.
  if (cleaned.startsWith("0") && cleaned.length === 11) {
    return cleaned.slice(1);
  }
  return cleaned;
}

/**
 * Escapes regex metacharacters so user search text cannot alter MongoDB $regex behavior
 * or trigger expensive backtracking patterns.
 *
 * @param {string} value - Raw user search string.
 * @returns {string}
 */
export function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Shared validation schema for both the React enquiry form and POST /api/leads.
 * Using z.string() rejects non-string JSON values (numbers, objects, arrays) outright.
 */
export const leadFormSchema = z.object({
  name: z
    .string({ required_error: "Name is required", invalid_type_error: "Name must be text" })
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(100, "Name must be 100 characters or fewer"),
  email: z
    .string({ required_error: "Email is required", invalid_type_error: "Email must be text" })
    .trim()
    .toLowerCase()
    .email("Enter a valid email address")
    .max(254, "Email is too long"),
  phone: z
    .string({ required_error: "Phone is required", invalid_type_error: "Phone must be text" })
    .transform((value) => normalizePhone(value))
    .refine((value) => /^[6-9]\d{9}$/.test(value), {
      message: "Enter a valid 10-digit Indian mobile number starting with 6-9",
    }),
  company: z
    .string({ required_error: "Company is required", invalid_type_error: "Company must be text" })
    .trim()
    .min(1, "Company is required")
    .max(100, "Company must be 100 characters or fewer"),
  budget: z.enum(BUDGET_OPTIONS, {
    errorMap: () => ({ message: "Please select a budget range" }),
  }),
  message: z
    .string({ required_error: "Message is required", invalid_type_error: "Message must be text" })
    .trim()
    .min(10, "Message must be at least 10 characters")
    .max(1000, "Message must be 1000 characters or fewer"),
  // Honeypot field: hidden from humans; bots often fill it.
  website: z
    .string({ invalid_type_error: "Invalid field value" })
    .optional(),
});

export const statusSchema = z.enum(LEAD_STATUSES, {
  errorMap: () => ({ message: "Invalid lead status" }),
});

export const updateStatusSchema = z.object({
  status: statusSchema,
});

export const loginSchema = z.object({
  password: z
    .string({ required_error: "Password is required", invalid_type_error: "Password must be text" })
    .min(1, "Password is required")
    .max(200, "Password is too long"),
});

export const listLeadsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional().default(""),
  budget: z
    .union([z.literal(""), z.enum(BUDGET_OPTIONS)])
    .optional()
    .default(""),
});

export const exportLeadsQuerySchema = z.object({
  search: z.string().trim().max(100).optional().default(""),
  budget: z
    .union([z.literal(""), z.enum(BUDGET_OPTIONS)])
    .optional()
    .default(""),
});

/**
 * Converts a ZodError into a flat { field: firstMessage } object for easy form display.
 *
 * @param {import("zod").ZodError} error - Error returned by schema.safeParse().
 * @returns {Record<string, string>}
 */
export function formatZodErrors(error) {
  const fieldErrors = error.flatten().fieldErrors;
  const formatted = {};
  for (const [key, messages] of Object.entries(fieldErrors)) {
    if (messages && messages.length > 0) {
      formatted[key] = messages[0];
    }
  }
  return formatted;
}

