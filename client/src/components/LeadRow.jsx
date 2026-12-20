import { LEAD_STATUSES } from "@leaddesk/shared/validation.js";
import StatusBadge from "./StatusBadge.jsx";

function formatDateTime(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/**
 * Renders a single lead table row plus an optional expanded detail row
 * showing the full message, status history timeline, and webhook controls.
 */
export default function LeadRow({
  lead,
  isExpanded,
  onToggleExpand,
  onStatusChange,
  onRetryWebhook,
  isUpdating,
  isRetrying,
}) {
  const webhookStatus = lead.webhook?.status || "none";

  return (
    <>
      <tr>
        <td>
          <div>
            <strong>{lead.name}</strong>
          </div>
          <div className="row-subtext">{lead.company}</div>
        </td>
        <td>
          <div>{lead.email}</div>
          <div className="row-subtext">{lead.phone}</div>
        </td>
        <td>{lead.budget}</td>
        <td>
          <div className="status-stack">
            <StatusBadge status={lead.status} />
            <select
              className="status-select"
              aria-label={`Change status for ${lead.name}`}
              value={lead.status}
              disabled={isUpdating}
              onChange={(e) => onStatusChange(lead.id, e.target.value)}
            >
              {LEAD_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>

            {webhookStatus === "failed" && (
              <div>
                <span className="badge badge-webhook-failed">webhook failed</span>
                <div>
                  <button
                    type="button"
                    className="btn btn-danger-outline"
                    style={{ marginTop: "0.35rem" }}
                    disabled={isRetrying}
                    onClick={() => onRetryWebhook(lead.id)}
                  >
                    {isRetrying ? "Retrying..." : "Retry webhook"}
                  </button>
                </div>
              </div>
            )}

            {webhookStatus === "sent" && (
              <span className="badge badge-webhook-sent">webhook sent</span>
            )}
          </div>
        </td>
        <td>
          <div>{formatDateTime(lead.createdAt)}</div>
          {lead.submissionCount > 1 && (
            <div className="row-subtext">Submitted {lead.submissionCount} times</div>
          )}
        </td>
        <td>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onToggleExpand(lead.id)}
            aria-expanded={isExpanded}
          >
            {isExpanded ? "Hide" : "Details"}
          </button>
        </td>
      </tr>

      {isExpanded && (
        <tr>
          <td colSpan={6} className="expanded-cell">
            <div className="expanded-grid">
              <div>
                <strong>Message</strong>
                <p style={{ margin: "0.35rem 0 0", whiteSpace: "pre-wrap" }}>{lead.message}</p>

                {webhookStatus !== "none" && (
                  <div style={{ marginTop: "0.9rem" }} className="row-subtext">
                    <strong>Webhook:</strong> {webhookStatus} ({lead.webhook.attempts} attempt
                    {lead.webhook.attempts === 1 ? "" : "s"})
                    {lead.webhook.lastAttemptAt && (
                      <> — last tried {formatDateTime(lead.webhook.lastAttemptAt)}</>
                    )}
                    {lead.webhook.lastError && <> — error: {lead.webhook.lastError}</>}
                  </div>
                )}
              </div>

              <div>
                <strong>Status history</strong>
                <ul className="history-list">
                  {(lead.statusHistory || []).map((entry, idx) => (
                    <li key={`${entry.status}-${entry.changedAt}-${idx}`}>
                      <StatusBadge status={entry.status} />
                      <span className="row-subtext">{formatDateTime(entry.changedAt)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

