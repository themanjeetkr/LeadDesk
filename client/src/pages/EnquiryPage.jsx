import { useState } from "react";
import { Link } from "react-router-dom";
import {
  BUDGET_OPTIONS,
  formatZodErrors,
  leadFormSchema,
} from "@leaddesk/shared/validation.js";
import { apiRequest } from "../api.js";

const INITIAL_FORM = {
  name: "",
  email: "",
  phone: "",
  company: "",
  budget: "",
  message: "",
  website: "", // Honeypot field — stays empty for human visitors.
};

/**
 * Public lead enquiry form mounted at "/".
 * Validates locally using the same zod schema the server runs on POST /api/leads.
 */
export default function EnquiryPage() {
  const [form, setForm] = useState(INITIAL_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [statusMessage, setStatusMessage] = useState(null); // { type: "success" | "error" | "warn", text: string }
  const [submitting, setSubmitting] = useState(false);

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setStatusMessage(null);

    const parsed = leadFormSchema.safeParse(form);
    if (!parsed.success) {
      setFieldErrors(formatZodErrors(parsed.error));
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const res = await apiRequest("/api/leads", {
        method: "POST",
        body: JSON.stringify(form),
      });

      if (res.status === 429) {
        setStatusMessage({
          type: "warn",
          text:
            res.data?.error ||
            "You've submitted a few enquiries already. Please wait a little while and try again.",
        });
        return;
      }

      if (res.status === 400 && res.data?.fieldErrors) {
        setFieldErrors(res.data.fieldErrors);
        setStatusMessage({
          type: "error",
          text: res.data.error || "Please check the highlighted fields.",
        });
        return;
      }

      if (!res.ok) {
        setStatusMessage({
          type: "error",
          text: res.data?.error || "Something went wrong. Please try again.",
        });
        return;
      }

      setStatusMessage({
        type: "success",
        text: res.data?.message || "Thanks! We've received your enquiry.",
      });
      setForm(INITIAL_FORM);
      localStorage.setItem("leaddesk-lead-added", String(Date.now()));
    } catch {
      setStatusMessage({
        type: "error",
        text: "Could not reach the server. Please check your connection and try again.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="narrow-shell">
      <header className="topbar">
        <div>
          <div className="brand">LeadDesk</div>
          <p className="subtitle">Tell us about your project and our team will reach out.</p>
        </div>
        <Link to="/admin" className="btn btn-secondary btn-sm">
          Admin
        </Link>
      </header>

      <section className="card">
        {statusMessage && (
          <div
            role="status"
            className={`alert alert-${statusMessage.type}`}
          >
            {statusMessage.text}
          </div>
        )}

        <form className="form-grid" onSubmit={handleSubmit} noValidate>
          {/* Hidden honeypot field to catch automated spam bots */}
          <div className="honeypot" aria-hidden="true">
            <label htmlFor="website">Website</label>
            <input
              id="website"
              name="website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={form.website}
              onChange={handleChange}
            />
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="name">Full name</label>
              <input
                id="name"
                name="name"
                type="text"
                autoComplete="name"
                className={fieldErrors.name ? "invalid" : ""}
                value={form.name}
                onChange={handleChange}
              />
              {fieldErrors.name && <span className="field-error">{fieldErrors.name}</span>}
            </div>

            <div className="field">
              <label htmlFor="company">Company</label>
              <input
                id="company"
                name="company"
                type="text"
                autoComplete="organization"
                className={fieldErrors.company ? "invalid" : ""}
                value={form.company}
                onChange={handleChange}
              />
              {fieldErrors.company && <span className="field-error">{fieldErrors.company}</span>}
            </div>
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="email">Work email</label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                className={fieldErrors.email ? "invalid" : ""}
                value={form.email}
                onChange={handleChange}
              />
              {fieldErrors.email && <span className="field-error">{fieldErrors.email}</span>}
            </div>

            <div className="field">
              <label htmlFor="phone">Phone (India)</label>
              <input
                id="phone"
                name="phone"
                type="tel"
                placeholder="9876543210 or +91 98765 43210"
                autoComplete="tel"
                className={fieldErrors.phone ? "invalid" : ""}
                value={form.phone}
                onChange={handleChange}
              />
              {fieldErrors.phone && <span className="field-error">{fieldErrors.phone}</span>}
            </div>
          </div>

          <div className="field">
            <label htmlFor="budget">Estimated budget</label>
            <select
              id="budget"
              name="budget"
              className={fieldErrors.budget ? "invalid" : ""}
              value={form.budget}
              onChange={handleChange}
            >
              <option value="">Select a budget range</option>
              {BUDGET_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            {fieldErrors.budget && <span className="field-error">{fieldErrors.budget}</span>}
          </div>

          <div className="field">
            <label htmlFor="message">How can we help?</label>
            <textarea
              id="message"
              name="message"
              rows={4}
              maxLength={1000}
              placeholder="Share a brief overview of what you need (minimum 10 characters)..."
              className={fieldErrors.message ? "invalid" : ""}
              value={form.message}
              onChange={handleChange}
            />
            <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem" }}>
              {fieldErrors.message ? (
                <span className="field-error">{fieldErrors.message}</span>
              ) : (
                <span />
              )}
              <span className="field-hint">{form.message.length}/1000</span>
            </div>
          </div>

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "Submitting..." : "Send Enquiry"}
          </button>
        </form>
      </section>
    </main>
  );
}

