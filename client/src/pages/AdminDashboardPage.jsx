import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BUDGET_OPTIONS } from "@leaddesk/shared/validation.js";
import { apiRequest } from "../api.js";
import LeadRow from "../components/LeadRow.jsx";

const PAGE_SIZE = 20;

/**
 * Admin dashboard mounted at "/admin".
 * Provides debounced search, budget filter, pagination, status updates with history,
 * webhook retry, and filtered CSV export.
 */
export default function AdminDashboardPage() {
  const navigate = useNavigate();
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [budgetFilter, setBudgetFilter] = useState("");
  const [page, setPage] = useState(1);

  const [leads, setLeads] = useState([]);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [expandedId, setExpandedId] = useState(null);
  const [updatingId, setUpdatingId] = useState(null);
  const [retryingId, setRetryingId] = useState(null);

  // Debounce search input so typing does not fire a DB query on every keystroke.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);

    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchLeads = useCallback(async () => {
    setLoading(true);
    setError("");

    const params = new URLSearchParams({
      page: String(page),
      limit: String(PAGE_SIZE),
    });
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (budgetFilter) params.set("budget", budgetFilter);

    try {
      const res = await apiRequest(`/api/admin/leads?${params.toString()}`);

      if (res.status === 401) {
        navigate("/admin/login", { replace: true });
        return;
      }

      if (!res.ok) {
        setError(res.data?.error || "Failed to load leads.");
        return;
      }

      setLeads(res.data.items);
      setMeta({ total: res.data.total, totalPages: res.data.totalPages });
    } catch {
      setError("Network error while loading leads.");
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, budgetFilter, navigate]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  useEffect(() => {
    function refreshWhenFocused() {
      if (document.visibilityState === "visible") {
        fetchLeads();
      }
    }

    function refreshAfterSubmission(event) {
      if (event.key === "leaddesk-lead-added") {
        fetchLeads();
      }
    }

    window.addEventListener("focus", refreshWhenFocused);
    document.addEventListener("visibilitychange", refreshWhenFocused);
    window.addEventListener("storage", refreshAfterSubmission);

    return () => {
      window.removeEventListener("focus", refreshWhenFocused);
      document.removeEventListener("visibilitychange", refreshWhenFocused);
      window.removeEventListener("storage", refreshAfterSubmission);
    };
  }, [fetchLeads]);

  async function handleStatusChange(leadId, newStatus) {
    setUpdatingId(leadId);
    setError("");

    try {
      const res = await apiRequest(`/api/admin/leads/${leadId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: newStatus }),
      });

      if (res.status === 401) {
        navigate("/admin/login", { replace: true });
        return;
      }

      if (!res.ok) {
        setError(res.data?.error || "Could not update lead status.");
        return;
      }

      setLeads((prev) => prev.map((item) => (item.id === leadId ? res.data.lead : item)));
    } catch {
      setError("Network error while updating status.");
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleRetryWebhook(leadId) {
    setRetryingId(leadId);
    setError("");

    try {
      const res = await apiRequest(`/api/admin/leads/${leadId}/retry-webhook`, {
        method: "POST",
      });

      if (res.status === 401) {
        navigate("/admin/login", { replace: true });
        return;
      }

      if (!res.ok) {
        setError(res.data?.error || "Could not retry webhook.");
        return;
      }

      setLeads((prev) => prev.map((item) => (item.id === leadId ? res.data.lead : item)));
    } catch {
      setError("Network error while retrying webhook.");
    } finally {
      setRetryingId(null);
    }
  }

  function handleExportCsv() {
    const params = new URLSearchParams();
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (budgetFilter) params.set("budget", budgetFilter);
    const query = params.toString();
    window.location.href = `/api/admin/leads/export${query ? `?${query}` : ""}`;
  }

  async function handleLogout() {
    await apiRequest("/api/admin/logout", { method: "POST" });
    navigate("/admin/login", { replace: true });
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <div>
          <div className="brand">LeadDesk Dashboard</div>
          <p className="subtitle">
            {loading
              ? "Loading leads..."
              : `${meta.total} ${meta.total === 1 ? "lead" : "leads"} matching current filters`}
          </p>
        </div>

        <div style={{ display: "flex", gap: "0.5rem" }}>
          <Link to="/" className="btn btn-secondary btn-sm">
            Public Form
          </Link>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
            Sign Out
          </button>
        </div>
      </header>

      {error && (
        <div role="alert" className="alert alert-error">
          {error}
        </div>
      )}

      <div className="toolbar">
        <input
          type="search"
          aria-label="Search leads"
          placeholder="Search name, email, or phone..."
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />

        <select
          aria-label="Filter by budget"
          value={budgetFilter}
          onChange={(e) => {
            setBudgetFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All budgets</option>
          {BUDGET_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>

        <button type="button" className="btn btn-primary btn-sm" onClick={handleExportCsv}>
          Export CSV
        </button>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Lead</th>
              <th>Contact</th>
              <th>Budget</th>
              <th>Status</th>
              <th>Created</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} className="empty-state">
                  Loading leads...
                </td>
              </tr>
            ) : leads.length === 0 ? (
              <tr>
                <td colSpan={6} className="empty-state">
                  No leads found.
                </td>
              </tr>
            ) : (
              leads.map((lead) => (
                <LeadRow
                  key={lead.id}
                  lead={lead}
                  isExpanded={expandedId === lead.id}
                  onToggleExpand={(id) => setExpandedId((prev) => (prev === id ? null : id))}
                  onStatusChange={handleStatusChange}
                  onRetryWebhook={handleRetryWebhook}
                  isUpdating={updatingId === lead.id}
                  isRetrying={retryingId === lead.id}
                />
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="pagination">
        <span>
          Page {page} of {meta.totalPages}
        </span>
        <div className="pagination-controls">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={page >= meta.totalPages || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      </div>
    </main>
  );
}

