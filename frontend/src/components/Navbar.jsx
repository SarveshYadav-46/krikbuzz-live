import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import ThemeToggle from "./ThemeToggle";
import { CloseIcon, MenuIcon } from "./Icons";

const baseNavLinks = [
  { label: "Home", to: "/" },
  { label: "Live Match", to: "/live" },
];

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isAuthenticated, isAdmin, logout } = useAuth();

  const navLinks = isAdmin
    ? [...baseNavLinks, { label: "Admin", to: "/admin" }]
    : baseNavLinks;

  const handleLogout = () => {
    logout();
    setMenuOpen(false);
    if (location.pathname.startsWith("/admin")) {
      navigate("/", { replace: true });
    }
  };

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  };

  return (
    <header className="kb-theme-surface sticky top-0 z-50 border-b border-kb-border bg-kb-surface/95 backdrop-blur-md">
      <nav
        aria-label="Main navigation"
        className="mx-auto flex h-[60px] max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8"
      >
        <Link
          to="/"
          className="flex shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-accent"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 text-sm font-black text-white shadow-sm">
            K
          </span>
          <div className="leading-tight">
            <span className="block text-[15px] font-extrabold tracking-tight text-kb-text">
              Krikbuzz <span className="text-kb-accent-text">Live</span>
            </span>
            <span className="block text-[9px] font-semibold uppercase tracking-widest text-kb-subtle">
              AI Cricket Platform
            </span>
          </div>
        </Link>

        {/* Desktop navigation */}
        <ul className="hidden items-center gap-5 md:flex">
          {navLinks.map((link) => {
            const isActive =
              link.to === "/"
                ? location.pathname === "/"
                : location.pathname.startsWith(link.to);
            return (
              <li key={link.label}>
                <Link
                  to={link.to}
                  aria-current={isActive ? "page" : undefined}
                  className={`text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-accent ${
                    isActive
                      ? "text-kb-accent-text"
                      : "text-kb-muted hover:text-kb-text"
                  }`}
                >
                  {link.label}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="hidden items-center gap-2 md:flex">
          {installPrompt && (
            <button
              type="button"
              onClick={handleInstallClick}
              className="inline-flex h-8 items-center rounded-lg border border-sky-500/35 bg-[var(--kb-info-soft)] px-2.5 text-xs font-semibold text-kb-info-text hover:brightness-105"
            >
              Install App
            </button>
          )}
          <ThemeToggle compact />
          {isAuthenticated ? (
            <>
              <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-kb-border bg-kb-inset px-2.5 text-xs font-semibold text-kb-text">
                <span className="max-w-[130px] truncate">{user.name}</span>
                {isAdmin && (
                  <span className="rounded bg-[var(--kb-ai-soft)] px-1.5 py-0.5 text-[10px] font-bold uppercase text-kb-ai-text">
                    Admin
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="h-8 rounded-lg border border-kb-border bg-kb-inset px-3 text-xs font-semibold text-kb-muted hover:border-red-500/50 hover:text-kb-danger-text"
              >
                Log Out
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="inline-flex h-8 items-center rounded-lg border border-kb-border bg-kb-inset px-3 text-xs font-semibold text-kb-text hover:border-kb-accent"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className="inline-flex h-8 items-center rounded-lg bg-kb-accent px-3 text-xs font-bold text-kb-accent-fg hover:bg-kb-accent-hover"
              >
                Register
              </Link>
            </>
          )}
        </div>

        {/* Mobile controls */}
        <div className="flex items-center gap-1.5 md:hidden">
          <ThemeToggle compact />
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            aria-expanded={menuOpen}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-kb-border bg-kb-surface text-kb-muted hover:border-kb-accent hover:text-kb-text"
          >
            {menuOpen ? (
              <CloseIcon className="h-4 w-4" />
            ) : (
              <MenuIcon className="h-4 w-4" />
            )}
          </button>
        </div>
      </nav>

      {/* Mobile navigation dropdown */}
      {menuOpen && (
        <div className="border-t border-kb-border bg-kb-surface px-4 py-3 md:hidden">
          <ul className="flex flex-col gap-1.5">
            {navLinks.map((link) => {
              const isActive =
                link.to === "/"
                  ? location.pathname === "/"
                  : location.pathname.startsWith(link.to);
              return (
                <li key={link.label}>
                  <Link
                    to={link.to}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => setMenuOpen(false)}
                    className={`block rounded-lg px-3 py-2 text-sm font-semibold ${
                      isActive
                        ? "bg-[var(--kb-accent-soft)] text-kb-accent-text"
                        : "text-kb-text hover:bg-kb-surface-2"
                    }`}
                  >
                    {link.label}
                  </Link>
                </li>
              );
            })}
            {installPrompt && (
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void handleInstallClick();
                  }}
                  className="w-full rounded-lg border border-sky-500/35 bg-[var(--kb-info-soft)] px-3 py-2 text-left text-sm font-semibold text-kb-info-text"
                >
                  Install Krikbuzz Live App
                </button>
              </li>
            )}
            {isAuthenticated ? (
              <li className="mt-1 flex items-center justify-between gap-2 border-t border-kb-border pt-2">
                <span className="truncate px-2 text-xs font-semibold text-kb-text">
                  {user.name} {isAdmin ? "(Admin)" : "(Fan)"}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-lg border border-kb-border bg-kb-inset px-3 py-1.5 text-xs font-semibold text-kb-danger-text"
                >
                  Log Out
                </button>
              </li>
            ) : (
              <li className="mt-1 grid grid-cols-2 gap-2 border-t border-kb-border pt-2">
                <Link
                  to="/login"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg border border-kb-border bg-kb-inset px-3 py-2 text-center text-xs font-semibold text-kb-text"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg bg-kb-accent px-3 py-2 text-center text-xs font-bold text-kb-accent-fg"
                >
                  Register
                </Link>
              </li>
            )}
          </ul>
        </div>
      )}
    </header>
  );
}
