import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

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
    const onInstalled = () => {
      setInstallPrompt(null);
    };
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
    <header className="sticky top-0 z-50 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
      <nav
        aria-label="Main navigation"
        className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8"
      >
        <Link
          to="/"
          className="flex items-center gap-2.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-600 font-black text-slate-950 shadow-md shadow-emerald-500/20">
            K
          </span>
          <div className="leading-tight">
            <span className="block text-base font-extrabold tracking-tight text-white">
              Krikbuzz <span className="text-emerald-400">Live</span>
            </span>
            <span className="block text-[10px] font-semibold uppercase tracking-widest text-slate-400">
              AI Cricket Platform
            </span>
          </div>
        </Link>

        {/* Desktop navigation */}
        <ul className="hidden items-center gap-6 md:flex">
          {navLinks.map((link) => {
            const isActive =
              link.to === "/"
                ? location.pathname === "/"
                : location.pathname.startsWith(link.to) ||
                  location.pathname.startsWith("/matches/");
            return (
              <li key={link.label}>
                <Link
                  to={link.to}
                  aria-current={isActive ? "page" : undefined}
                  className={`text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                    isActive
                      ? "text-emerald-400"
                      : "text-slate-300 hover:text-emerald-300"
                  }`}
                >
                  {link.label}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="hidden items-center gap-2.5 md:flex">
          {installPrompt && (
            <button
              type="button"
              onClick={handleInstallClick}
              className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400"
            >
              Install App
            </button>
          )}
          {isAuthenticated ? (
            <>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-semibold text-slate-200">
                <span className="max-w-[140px] truncate">{user.name}</span>
                {isAdmin && (
                  <span className="rounded bg-indigo-500/25 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-300">
                    Admin
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-rose-500/50 hover:text-rose-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-400"
              >
                Log Out
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
              >
                Register
              </Link>
            </>
          )}
        </div>

        {/* Mobile menu toggle */}
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          aria-expanded={menuOpen}
          className="inline-flex items-center justify-center rounded-lg border border-slate-800 p-2 text-slate-300 transition hover:border-slate-700 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 md:hidden"
        >
          <svg
            className="h-5 w-5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            {menuOpen ? (
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M6 18L18 6M6 6l12 12"
              />
            ) : (
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4 6h16M4 12h16M4 18h16"
              />
            )}
          </svg>
        </button>
      </nav>

      {/* Mobile navigation dropdown */}
      {menuOpen && (
        <div className="border-t border-slate-800 bg-slate-950 px-4 py-3 md:hidden">
          <ul className="flex flex-col gap-2">
            {navLinks.map((link) => {
              const isActive =
                link.to === "/"
                  ? location.pathname === "/"
                  : location.pathname.startsWith(link.to) ||
                    location.pathname.startsWith("/matches/");
              return (
                <li key={link.label}>
                  <Link
                    to={link.to}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => setMenuOpen(false)}
                    className={`block rounded-lg px-3 py-2 text-sm font-semibold transition hover:bg-slate-900 hover:text-emerald-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                      isActive ? "bg-slate-900/70 text-emerald-400" : "text-slate-200"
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
                  className="w-full rounded-lg border border-sky-500/30 bg-sky-500/15 px-3 py-2 text-left text-sm font-semibold text-sky-200"
                >
                  Install Krikbuzz Live App
                </button>
              </li>
            )}
            {isAuthenticated ? (
              <li className="mt-1 flex items-center justify-between gap-2 border-t border-slate-800 pt-2">
                <span className="truncate px-3 text-xs font-semibold text-slate-300">
                  {user.name} {isAdmin ? "(Admin)" : "(Fan)"}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-rose-200"
                >
                  Log Out
                </button>
              </li>
            ) : (
              <li className="mt-1 grid grid-cols-2 gap-2 border-t border-slate-800 pt-2">
                <Link
                  to="/login"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-center text-xs font-semibold text-slate-200"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg bg-emerald-500 px-3 py-2 text-center text-xs font-bold text-slate-950"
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
