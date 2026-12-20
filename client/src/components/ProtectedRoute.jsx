import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { apiRequest } from "../api.js";

/**
 * Checks session validity with GET /api/admin/me before rendering admin routes.
 * Redirects unauthenticated users to /admin/login.
 */
export default function ProtectedRoute({ children }) {
  const [status, setStatus] = useState("checking"); // "checking" | "auth" | "unauth"

  useEffect(() => {
    let active = true;

    apiRequest("/api/admin/me").then((res) => {
      if (!active) return;
      setStatus(res.ok ? "auth" : "unauth");
    });

    return () => {
      active = false;
    };
  }, []);

  if (status === "checking") {
    return (
      <main className="narrow-shell">
        <div className="card">Checking session...</div>
      </main>
    );
  }

  if (status === "unauth") {
    return <Navigate to="/admin/login" replace />;
  }

  return children;
}

