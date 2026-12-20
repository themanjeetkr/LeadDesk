import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiRequest } from "../api.js";

/**
 * Admin sign-in page mounted at "/admin/login".
 */
export default function AdminLoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const res = await apiRequest("/api/admin/login", {
        method: "POST",
        body: JSON.stringify({ password }),
      });

      if (!res.ok) {
        setError(res.data?.error || "Invalid credentials");
        return;
      }

      navigate("/admin", { replace: true });
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="narrow-shell">
      <header className="topbar">
        <div>
          <div className="brand">LeadDesk Admin</div>
          <p className="subtitle">Sign in to review and manage incoming leads.</p>
        </div>
        <Link to="/" className="btn btn-secondary btn-sm">
          Back to form
        </Link>
      </header>

      <section className="card">
        {error && (
          <div role="alert" className="alert alert-error">
            {error}
          </div>
        )}

        <form className="form-grid" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="password">Admin password</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "Signing in..." : "Sign In"}
          </button>
        </form>
      </section>
    </main>
  );
}

