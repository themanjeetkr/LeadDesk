/**
 * Displays a colored pill badge for a lead's workflow status.
 */
export default function StatusBadge({ status }) {
  return <span className={`badge badge-${status}`}>{status}</span>;
}

