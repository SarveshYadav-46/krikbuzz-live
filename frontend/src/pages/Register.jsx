import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function Register() {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = location.state?.from || null;

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2 || trimmedName.length > 80) {
      setError("Name must be between 2 and 80 characters.");
      return;
    }
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await signup({
        name: trimmedName,
        email: trimmedEmail,
        password,
      });
      navigate(fromPath && fromPath !== "/admin" ? fromPath : "/live", {
        replace: true,
      });
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          "Unable to create account. Please try again."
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
          <span className="inline-flex items-center rounded-full border border-indigo-500/30 bg-[var(--kb-ai-soft)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-kb-ai-text">
            Fan Registration
          </span>
          <h1 className="mt-3 text-xl font-extrabold text-kb-text">
            Create your account
          </h1>
          <p className="mt-1 text-xs text-kb-muted">
            Public registrations create a{" "}
            <strong className="text-kb-accent-text">Fan</strong> account for live
            predictions and chat.
          </p>
        </div>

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
              htmlFor="register-name"
              className="block text-[11px] font-bold uppercase tracking-wider text-kb-muted"
            >
              Display Name
            </label>
            <input
              id="register-name"
              type="text"
              autoComplete="name"
              required
              minLength={2}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Cricket Fan"
              className="mt-1 h-10 w-full rounded-[10px] border border-kb-border bg-kb-inset px-3 text-sm text-kb-text placeholder-kb-subtle focus:border-kb-accent focus:outline-none focus:ring-1 focus:ring-kb-accent"
            />
          </div>

          <div>
            <label
              htmlFor="register-email"
              className="block text-[11px] font-bold uppercase tracking-wider text-kb-muted"
            >
              Email Address
            </label>
            <input
              id="register-email"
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
              htmlFor="register-password"
              className="block text-[11px] font-bold uppercase tracking-wider text-kb-muted"
            >
              Password
            </label>
            <div className="relative mt-1">
              <input
                id="register-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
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

          <div>
            <label
              htmlFor="register-confirm"
              className="block text-[11px] font-bold uppercase tracking-wider text-kb-muted"
            >
              Confirm Password
            </label>
            <input
              id="register-confirm"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your password"
              className="mt-1 h-10 w-full rounded-[10px] border border-kb-border bg-kb-inset px-3 text-sm text-kb-text placeholder-kb-subtle focus:border-kb-accent focus:outline-none focus:ring-1 focus:ring-kb-accent"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 inline-flex h-10 w-full items-center justify-center rounded-[10px] bg-kb-accent px-5 text-sm font-bold text-kb-accent-fg hover:bg-kb-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Creating account..." : "Create Fan Account"}
          </button>
        </form>

        <p className="mt-5 border-t border-kb-border pt-4 text-center text-xs text-kb-muted">
          Already have an account?{" "}
          <Link
            to="/login"
            state={{ from: fromPath }}
            className="font-semibold text-kb-accent-text hover:underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
