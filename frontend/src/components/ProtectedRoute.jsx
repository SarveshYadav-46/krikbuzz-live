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
        <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 px-6 py-4 text-sm text-slate-300">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400" />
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
        <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-8 text-center">
          <h1 className="text-xl font-bold text-rose-200">
            Admin Access Required
          </h1>
          <p className="mt-2 text-sm text-rose-100/80">
            Your account does not have administrator permissions to view this
            dashboard or control the match simulator.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              to="/live"
              className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              Open Live Match Centre
            </Link>
            <Link
              to="/"
              className="rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-semibold text-slate-200 transition hover:text-white"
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
