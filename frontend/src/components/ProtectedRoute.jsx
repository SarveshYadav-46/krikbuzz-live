import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function ProtectedRoute({ children, requireAdmin = false }) {
  const { isAuthenticated, isAdmin, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <main
        id="main-content"
        className="mx-auto flex w-full max-w-4xl flex-1 items-center justify-center px-4 py-20"
      >
        <div className="kb-card-shadow flex items-center gap-3 rounded-[12px] border border-kb-border bg-kb-surface px-5 py-3.5 text-sm text-kb-muted">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-kb-accent" />
          Verifying session...
        </div>
      </main>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (requireAdmin && !isAdmin) {
    return (
      <main
        id="main-content"
        className="mx-auto w-full max-w-2xl flex-1 px-4 py-16 sm:px-6"
      >
        <div className="rounded-[12px] border border-red-500/35 bg-[var(--kb-danger-soft)] p-8 text-center">
          <h1 className="text-lg font-bold text-kb-danger-text">
            Admin Access Required
          </h1>
          <p className="mt-2 text-sm text-kb-muted">
            Your account does not have administrator permissions to view this
            dashboard or control the match simulator.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              to="/live"
              className="rounded-lg bg-kb-accent px-4 py-2 text-sm font-bold text-kb-accent-fg hover:bg-kb-accent-hover"
            >
              Open Live Match Centre
            </Link>
            <Link
              to="/"
              className="rounded-lg border border-kb-border bg-kb-surface px-4 py-2 text-sm font-semibold text-kb-text hover:border-kb-accent"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return children;
}
