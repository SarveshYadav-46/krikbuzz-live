import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function Login() {
  const { login, sessionNotice, clearNotice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = location.state?.from || null;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (clearNotice) clearNotice();

    const trimmedEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      const data = await login({ email: trimmedEmail, password });
      if (data.user?.role === "admin") {
        navigate("/admin", { replace: true });
      } else {
        navigate(fromPath && fromPath !== "/admin" ? fromPath : "/live", {
          replace: true,
        });
      }
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          "Unable to sign in. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main
      id="main-content"
      className="mx-auto flex w-full max-w-md flex-1 items-center px-4 py-10 sm:px-6"
    >
      <div className="kb-card-shadow w-full rounded-[12px] border border-kb-border bg-kb-surface p-6 sm:p-7">
        <div className="text-center">
          <span className="inline-flex items-center rounded-full border border-emerald-600/30 bg-[var(--kb-accent-soft)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-kb-accent-text">
            Krikbuzz Live Account
          </span>
          <h1 className="mt-3 text-xl font-extrabold text-kb-text">
            Sign in to your account
          </h1>
          <p className="mt-1 text-xs text-kb-muted">
            Submit over predictions, join live fan chat, or access admin controls.
          </p>
        </div>

        {sessionNotice && (
          <div
            role="status"
            className="mt-4 rounded-lg border border-amber-500/35 bg-[var(--kb-warning-soft)] px-3.5 py-2.5 text-xs font-medium text-kb-warning-text"
          >
            {sessionNotice}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-500/35 bg-[var(--kb-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-kb-danger-text"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5" noValidate>
          <div>
            <label
              htmlFor="login-email"
              className="block text-[11px] font-bold uppercase tracking-wider text-kb-muted"
            >
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@example.com"
              className="mt-1 h-10 w-full rounded-[10px] border border-kb-border bg-kb-inset px-3 text-sm text-kb-text placeholder-kb-subtle focus:border-kb-accent focus:outline-none focus:ring-1 focus:ring-kb-accent"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-[11px] font-bold uppercase tracking-wider text-kb-muted"
            >
              Password
            </label>
            <div className="relative mt-1">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="h-10 w-full rounded-[10px] border border-kb-border bg-kb-inset px-3 pr-14 text-sm text-kb-text placeholder-kb-subtle focus:border-kb-accent focus:outline-none focus:ring-1 focus:ring-kb-accent"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-2 py-1 text-[11px] font-semibold text-kb-muted hover:text-kb-accent-text"
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 inline-flex h-10 w-full items-center justify-center rounded-[10px] bg-kb-accent px-5 text-sm font-bold text-kb-accent-fg hover:bg-kb-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <div className="mt-5 space-y-1.5 border-t border-kb-border pt-4 text-center text-xs text-kb-muted">
          <p>
            New to Krikbuzz Live?{" "}
            <Link
              to="/register"
              state={{ from: fromPath }}
              className="font-semibold text-kb-accent-text hover:underline"
            >
              Create a fan account
            </Link>
          </p>
          <p>
            <Link to="/live" className="text-kb-subtle hover:text-kb-text">
              Continue watching as guest &rarr;
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
