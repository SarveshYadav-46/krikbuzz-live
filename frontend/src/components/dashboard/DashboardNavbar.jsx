import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import ThemeToggle from "../ThemeToggle";
import {
  BellIcon,
  BellOffIcon,
  ChatIcon,
  HomeIcon,
  LogOutIcon,
  RefreshIcon,
  ShieldIcon,
  UserIcon,
} from "../Icons";

function ConnectionPill({ status, reconnectAttempt, isOfflineMode }) {
  if (isOfflineMode) {
    return (
      <span
        className="inline-flex h-7 items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/12 px-2.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300"
        title="Offline mode — displaying cached scorecard"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        <span className="hidden sm:inline">Cached</span>
      </span>
    );
  }

  if (status === "connected") {
    return (
      <span
        className="inline-flex h-7 items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-500/12 px-2.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-500/30 dark:text-emerald-300"
        title="WebSocket connected"
      >
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
        <span className="hidden sm:inline">Connected</span>
      </span>
    );
  }

  if (status === "reconnecting" || status === "connecting") {
    return (
      <span
        className="inline-flex h-7 items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/12 px-2.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300"
        title={
          status === "reconnecting"
            ? `Reconnecting (attempt #${reconnectAttempt})`
            : "Connecting to live stream"
        }
      >
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
        <span className="hidden sm:inline">
          {status === "reconnecting"
            ? `Retry${reconnectAttempt > 0 ? ` #${reconnectAttempt}` : ""}`
            : "Connecting"}
        </span>
      </span>
    );
  }

  return (
    <span
      className="inline-flex h-7 items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/12 px-2.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300"
      title="WebSocket disconnected"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
      <span className="hidden sm:inline">Offline</span>
    </span>
  );
}

export default function DashboardNavbar({
  connectionStatus,
  reconnectAttempt,
  isOfflineMode,
  lastUpdated,
  onReconnect,
  wicketAlertsEnabled,
  onToggleWicketAlerts,
  chatOpen,
  unreadCount,
  onToggleChat,
}) {
  const { user, isAuthenticated, isAdmin, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/", { replace: true });
  };

  return (
    <header className="kb-theme-surface z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-kb-border bg-kb-surface px-3 sm:h-[58px] sm:px-4">
      {/* Left: Brand + Home + Demo Badge */}
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <Link
          to="/"
          className="flex shrink-0 items-center gap-2 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-accent"
          title="Krikbuzz Live — Home"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 text-sm font-black text-white shadow-sm">
            K
          </span>
          <span className="text-sm font-extrabold tracking-tight text-kb-text sm:text-[15px]">
            Krikbuzz <span className="text-kb-accent-text">Live</span>
          </span>
        </Link>

        <span className="hidden h-5 w-px bg-kb-border sm:inline-block" aria-hidden="true" />

        <Link
          to="/"
          aria-label="Home"
          title="Back to Home"
          className="hidden h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-kb-muted hover:bg-kb-surface-2 hover:text-kb-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-accent sm:inline-flex"
        >
          <HomeIcon className="h-3.5 w-3.5" />
          <span className="hidden desktop:inline">Home</span>
        </Link>

        <span
          className="hidden items-center rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-kb-ai-text md:inline-flex"
          title="Simulated T20 Demo Match — no real-world broadcast feed"
        >
          Demo Match
        </span>
      </div>

      {/* Right: Status + Controls + Theme + Auth */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <ConnectionPill
          status={connectionStatus}
          reconnectAttempt={reconnectAttempt}
          isOfflineMode={isOfflineMode}
        />

        {lastUpdated && (
          <span
            className="hidden text-[11px] font-medium tabular-nums text-kb-muted desktop:inline"
            title={isOfflineMode ? "Offline snapshot time" : "Last updated time"}
          >
            {isOfflineMode ? "Saved " : ""}
            {lastUpdated.toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })}
          </span>
        )}

        <button
          type="button"
          onClick={onReconnect}
          aria-label={connectionStatus === "connected" ? "Reconnect WebSocket" : "Retry connection"}
          title={connectionStatus === "connected" ? "Reconnect live stream" : "Retry live stream"}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-kb-border bg-kb-inset text-kb-muted hover:border-kb-accent hover:text-kb-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-accent"
        >
          <RefreshIcon className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleWicketAlerts}
          aria-pressed={wicketAlertsEnabled}
          aria-label={`Wicket alerts: ${wicketAlertsEnabled ? "On" : "Off"}`}
          title={`In-app wicket alerts: ${wicketAlertsEnabled ? "On" : "Off"}`}
          className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-accent ${
            wicketAlertsEnabled
              ? "border-rose-500/40 bg-rose-500/12 text-rose-600 dark:text-rose-300"
              : "border-kb-border bg-kb-inset text-kb-muted hover:border-kb-accent hover:text-kb-text"
          }`}
        >
          {wicketAlertsEnabled ? (
            <BellIcon className="h-3.5 w-3.5" />
          ) : (
            <BellOffIcon className="h-3.5 w-3.5" />
          )}
          <span className="hidden lg:inline">
            {wicketAlertsEnabled ? "Alerts" : "Muted"}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleChat}
          aria-pressed={chatOpen}
          aria-label={chatOpen ? "Close live fan chat" : "Open live fan chat"}
          title={chatOpen ? "Close Live Chat" : "Open Live Chat"}
          className={`relative inline-flex h-8 items-center gap-1.5 rounded-lg border px-2 text-[11px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-accent ${
            chatOpen
              ? "border-kb-accent/40 bg-emerald-500/12 text-kb-accent-text"
              : "border-kb-border bg-kb-inset text-kb-muted hover:border-kb-accent hover:text-kb-text"
          }`}
        >
          <ChatIcon className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Chat</span>
          {!chatOpen && unreadCount > 0 && (
            <span
              className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-kb-danger px-1 text-[10px] font-bold text-white"
              aria-label={`${unreadCount} unread messages`}
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>

        <ThemeToggle compact />

        <span className="hidden h-5 w-px bg-kb-border sm:inline-block" aria-hidden="true" />

        {isAuthenticated ? (
          <div className="flex items-center gap-1.5">
            {isAdmin && (
              <Link
                to="/admin"
                aria-label="Admin dashboard"
                title="Open Admin Dashboard"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-indigo-500/35 bg-indigo-500/12 px-2 text-[11px] font-semibold text-kb-ai-text hover:bg-indigo-500/20"
              >
                <ShieldIcon className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">Admin</span>
              </Link>
            )}
            <span
              className="hidden h-8 items-center gap-1.5 rounded-lg border border-kb-border bg-kb-inset px-2.5 text-xs font-semibold text-kb-text md:inline-flex"
              title={`Signed in as ${user.name}${user.email ? ` (${user.email})` : ""}`}
            >
              <UserIcon className="h-3.5 w-3.5 text-kb-accent-text" />
              <span className="max-w-[100px] truncate">{user.name}</span>
            </span>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Log out"
              title="Log out"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-kb-border bg-kb-inset text-kb-muted hover:border-rose-500/50 hover:text-rose-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500 dark:hover:text-rose-300"
            >
              <LogOutIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <Link
              to="/login"
              state={{ from: "/live" }}
              className="inline-flex h-8 items-center rounded-lg border border-kb-border bg-kb-inset px-2.5 text-xs font-semibold text-kb-text hover:border-kb-accent"
            >
              <span className="hidden sm:inline">Sign In</span>
              <UserIcon className="h-3.5 w-3.5 sm:hidden" />
            </Link>
            <Link
              to="/register"
              state={{ from: "/live" }}
              className="hidden h-8 items-center rounded-lg bg-kb-accent px-2.5 text-xs font-bold text-kb-accent-fg hover:bg-kb-accent-hover sm:inline-flex"
            >
              Register
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
