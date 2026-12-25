import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useMatch } from "../hooks/useMatch";
import { usePredictions } from "../hooks/usePredictions";
import { useChat } from "../hooks/useChat";
import { useAskMatch } from "../hooks/useAskMatch";
import { useWicketAlerts } from "../hooks/useWicketAlerts";
import DashboardLayout from "../components/dashboard/DashboardLayout";
import DashboardNavbar from "../components/dashboard/DashboardNavbar";
import DashboardSidebar from "../components/dashboard/DashboardSidebar";
import CompactScoreboard from "../components/dashboard/CompactScoreboard";
import CurrentBatters from "../components/dashboard/CurrentBatters";
import CommentaryPanel from "../components/dashboard/CommentaryPanel";
import ChatSidebar from "../components/dashboard/ChatSidebar";
import AIAssistantDrawer from "../components/dashboard/AIAssistantDrawer";
import MobileNavigation from "../components/dashboard/MobileNavigation";
import BattingTable from "../components/BattingTable";
import BowlingTable from "../components/BowlingTable";
import PredictionCard from "../components/PredictionCard";
import Leaderboard from "../components/Leaderboard";
import PredictionHistory from "../components/PredictionHistory";
import InningsSummaryCard from "../components/InningsSummaryCard";
import { CloseIcon } from "../components/Icons";

const SIDEBAR_STORAGE_KEY = "krikbuzz-sidebar-collapsed";

function getInitialSidebarCollapsed() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function getInitialChatOpen() {
  if (typeof window === "undefined") return true;
  return window.innerWidth >= 1200;
}

export default function LiveMatch() {
  const { id } = useParams();
  const matchId = id || "demo";

  const [activeSection, setActiveSection] = useState("live");
  const [selectedScorecardInnings, setSelectedScorecardInnings] = useState(null);
  const [battingExpanded, setBattingExpanded] = useState(true);
  const [bowlingExpanded, setBowlingExpanded] = useState(true);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(getInitialSidebarCollapsed);
  const [chatOpen, setChatOpen] = useState(getInitialChatOpen);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);
  const [inningsSummaries, setInningsSummaries] = useState([]);

  const chatOpenRef = useRef(chatOpen);
  const lastSeenMsgCountRef = useRef(0);
  const chatInitializedRef = useRef(false);

  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) {
      setUnreadCount(0);
    }
  }, [chatOpen]);

  const { user, isAuthenticated, isAdmin } = useAuth();
  const predictions = usePredictions(matchId, user);
  const chat = useChat(matchId, user);
  const askMatch = useAskMatch(matchId);
  const wicketAlerts = useWicketAlerts();

  // Track unread chat messages arriving while chat panel is closed
  useEffect(() => {
    if (chat.loading) return;
    if (!chatInitializedRef.current) {
      chatInitializedRef.current = true;
      lastSeenMsgCountRef.current = chat.messages.length;
      return;
    }
    const diff = chat.messages.length - lastSeenMsgCountRef.current;
    lastSeenMsgCountRef.current = chat.messages.length;
    if (diff > 0 && !chatOpenRef.current) {
      setUnreadCount((prev) => prev + diff);
    }
  }, [chat.loading, chat.messages.length]);

  // Reset unread tracking when switching matches
  useEffect(() => {
    chatInitializedRef.current = false;
    lastSeenMsgCountRef.current = 0;
    setUnreadCount(0);
  }, [matchId]);

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const fetchInningsSummaries = useCallback(() => {
    api
      .get(`/api/matches/${encodeURIComponent(matchId)}/innings-summaries`)
      .then((res) => {
        if (Array.isArray(res.data?.summaries)) {
          setInningsSummaries(res.data.summaries);
        }
      })
      .catch(() => {
        // Non-fatal
      });
  }, [matchId]);

  useEffect(() => {
    fetchInningsSummaries();
    const handleOnline = () => fetchInningsSummaries();
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("online", handleOnline);
    };
  }, [fetchInningsSummaries]);

  useEffect(() => {
    if (!wicketAlerts.alert) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        wicketAlerts.dismiss();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [wicketAlerts.alert, wicketAlerts.dismiss]);

  const handleSharedWsEvent = useCallback(
    (msg) => {
      if (msg?.type === "ball") {
        wicketAlerts.notifyBall(msg);
        return;
      }
      if (msg?.type === "replay_complete" && msg.replayedCount > 0) {
        fetchInningsSummaries();
      }
      if (msg?.type === "innings_summary" && msg.summary) {
        setInningsSummaries((prev) => {
          const exists = prev.some(
            (s) => s.inningsId === msg.summary.inningsId
          );
          return exists ? prev : [msg.summary, ...prev].slice(0, 6);
        });
        return;
      }
      predictions.handleWsEvent(msg);
      chat.handleWsEvent(msg);
    },
    [
      chat.handleWsEvent,
      fetchInningsSummaries,
      predictions.handleWsEvent,
      wicketAlerts.notifyBall,
    ]
  );

  const {
    match,
    balls,
    loading,
    error,
    lastUpdated,
    connectionStatus,
    reconnectAttempt,
    wsError,
    isUsingCache,
    isBrowserOnline,
    retry,
  } = useMatch(matchId, { onEvent: handleSharedWsEvent });

  const isOfflineMode = isUsingCache || !isBrowserOnline;
  const isOfflineWithData =
    match &&
    (isOfflineMode ||
      connectionStatus === "disconnected" ||
      connectionStatus === "reconnecting");

  const chatProps = {
    messages: chat.messages,
    currentUser: chat.currentUser,
    isAuthenticated,
    loading: chat.loading,
    loadingOlder: chat.loadingOlder,
    sending: chat.sending,
    error: chat.error,
    sendFeedback: chat.sendFeedback,
    hasMore: chat.hasMore,
    cooldownSeconds: chat.cooldownSeconds,
    connectionStatus,
    onSend: chat.sendMessage,
    onLoadOlder: chat.loadOlder,
    onClearFeedback: chat.clearFeedback,
    onRetry: chat.refresh,
    draft: chatDraft,
    onDraftChange: setChatDraft,
  };

  const askProps = {
    answer: askMatch.answer,
    history: askMatch.history,
    loading: askMatch.loading,
    error: askMatch.error,
    onAsk: askMatch.ask,
    onClearError: askMatch.clearError,
  };

  const renderSectionContent = () => {
    if (loading && !match) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <svg
            className="h-7 w-7 animate-spin text-kb-accent"
            viewBox="0 0 24 24"
            fill="none"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
            />
          </svg>
          <p className="mt-3 text-xs font-medium text-kb-muted">
            Loading live match data for{" "}
            <code className="text-kb-accent-text">{matchId}</code>...
          </p>
        </div>
      );
    }

    if (!loading && error && !match) {
      return (
        <div className="m-4 rounded-[12px] border border-red-500/30 bg-[var(--kb-danger-soft)] p-6">
          <h2 className="text-base font-bold text-kb-danger-text">
            Unable to load match data
          </h2>
          <p className="mt-1.5 text-xs text-kb-text">{error}</p>
          <p className="mt-2 text-[11px] text-kb-muted">
            Ensure the backend server is running and connected to MongoDB Atlas.
          </p>
          <button
            type="button"
            onClick={retry}
            className="mt-4 rounded-lg bg-kb-danger px-4 py-2 text-xs font-bold text-white hover:brightness-110"
          >
            Try Again
          </button>
        </div>
      );
    }

    if (!loading && !error && !match) {
      return (
        <div className="m-4 rounded-[12px] border border-kb-border bg-kb-surface p-8 text-center">
          <h2 className="text-base font-bold text-kb-text">No match found</h2>
          <p className="mt-1.5 text-xs text-kb-muted">
            No live match data was returned for ID{" "}
            <code className="text-kb-accent-text">{matchId}</code>.
          </p>
        </div>
      );
    }

    // Notice banner for offline/reconnecting when cached data is visible
    const offlineBanner = isOfflineWithData && (
      <div
        role="status"
        className="shrink-0 rounded-[10px] border border-amber-500/35 bg-[var(--kb-warning-soft)] px-3 py-1.5 text-[11px] font-medium text-kb-warning-text"
      >
        {isOfflineMode
          ? "Offline mode: cached scorecard (not live)."
          : "Live stream interrupted — reconnecting automatically."}{" "}
        {lastUpdated ? `Saved ${lastUpdated.toLocaleTimeString()}. ` : ""}
        {wsError ? `${wsError}` : ""}
      </div>
    );

    if (activeSection === "live") {
      return (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 sm:p-3.5 md:overflow-hidden">
          {offlineBanner}
          <div className="shrink-0">
            <CurrentBatters
              match={match}
              balls={balls}
              onOpenScorecard={() => setActiveSection("scorecard")}
            />
          </div>

          <CommentaryPanel
            balls={balls}
            className="flex-1"
          />
        </div>
      );
    }

    if (activeSection === "scorecard") {
      const liveInnings = match?.innings === 2 ? 2 : 1;
      const hasFirstInningsSaved = Boolean(
        match?.firstInningsSummary ||
          (Array.isArray(match?.firstInningsBowlingStats) &&
            match.firstInningsBowlingStats.length > 0) ||
          (Array.isArray(match?.firstInningsBattingStats) &&
            match.firstInningsBattingStats.length > 0)
      );
      const effectiveInnings =
        selectedScorecardInnings === 1 && (liveInnings === 1 || hasFirstInningsSaved)
          ? 1
          : selectedScorecardInnings === 2 && liveInnings === 2
          ? 2
          : liveInnings;
      const viewingLiveInnings = effectiveInnings === liveInnings;

      const battingStatsView = viewingLiveInnings
        ? match?.battingStats || []
        : match?.firstInningsBattingStats || [];
      const battingTeamView = viewingLiveInnings
        ? match?.battingTeam
        : match?.firstInningsSummary?.team || match?.bowlingTeam;
      const scoreSummaryView = viewingLiveInnings
        ? `${match?.totalRuns ?? 0}/${match?.wickets ?? 0} (${match?.overs ?? "0.0"} ov)`
        : match?.firstInningsSummary
        ? `${match.firstInningsSummary.runs}/${match.firstInningsSummary.wickets} (${match.firstInningsSummary.overs} ov)`
        : "Completed";

      const bowlingStatsView = viewingLiveInnings
        ? match?.bowlingStats || []
        : match?.firstInningsBowlingStats || [];
      const bowlingTeamView = viewingLiveInnings
        ? match?.bowlingTeam
        : match?.battingTeam;

      return (
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 sm:p-4">
          {offlineBanner}

          {/* Innings selector */}
          <div
            role="tablist"
            aria-label="Select innings scorecard"
            className="flex flex-wrap items-center gap-2"
          >
            {[1, 2].map((inn) => {
              const isAvailable = inn === 1 || liveInnings === 2;
              const isSelected = effectiveInnings === inn;
              const isInnLive = inn === liveInnings;
              return (
                <button
                  key={inn}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  disabled={!isAvailable}
                  onClick={() => setSelectedScorecardInnings(inn)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                    isSelected
                      ? "border-kb-accent bg-[var(--kb-accent-soft)] text-kb-accent-text"
                      : isAvailable
                      ? "border-kb-border bg-kb-surface text-kb-muted hover:border-kb-accent/50 hover:text-kb-text"
                      : "cursor-not-allowed border-kb-border bg-kb-inset text-kb-subtle opacity-60"
                  }`}
                >
                  <span>Innings {inn}</span>
                  {isInnLive && (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                  )}
                  {!isAvailable && (
                    <span className="text-[10px] font-medium">(Yet to bat)</span>
                  )}
                </button>
              );
            })}
          </div>

          <BattingTable
            match={match}
            statsOverride={battingStatsView}
            teamOverride={battingTeamView}
            inningsOverride={effectiveInnings}
            scoreSummaryOverride={scoreSummaryView}
            isLiveInnings={viewingLiveInnings}
            isExpanded={battingExpanded}
            onToggleExpand={() => setBattingExpanded((prev) => !prev)}
          />
          <BowlingTable
            stats={bowlingStatsView}
            bowlingTeam={bowlingTeamView}
            innings={effectiveInnings}
            currentBowler={viewingLiveInnings ? match?.currentBowler : null}
            isLiveInnings={viewingLiveInnings}
            summaryText={scoreSummaryView}
            inningsLegalBalls={
              viewingLiveInnings
                ? Number(match?.legalBalls ?? 0)
                : match?.firstInningsSummary?.legalBalls ?? null
            }
            isExpanded={bowlingExpanded}
            onToggleExpand={() => setBowlingExpanded((prev) => !prev)}
          />
        </div>
      );
    }

    if (activeSection === "predictions") {
      return (
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 sm:p-4">
          {offlineBanner}
          <PredictionCard
            windowData={predictions.windowData}
            currentUser={predictions.currentUser}
            isAuthenticated={isAuthenticated}
            isAdmin={isAdmin}
            loading={predictions.loading}
            submitting={predictions.submitting}
            error={predictions.error}
            submitFeedback={predictions.submitFeedback}
            lastResult={predictions.lastResult}
            onSubmit={predictions.submit}
          />
        </div>
      );
    }

    if (activeSection === "leaderboard") {
      return (
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 sm:p-4">
          {offlineBanner}
          <Leaderboard
            leaderboard={predictions.leaderboard}
            currentUserId={predictions.currentUser?.userId || null}
            loading={predictions.loading}
            error={predictions.error}
          />
        </div>
      );
    }

    if (activeSection === "history") {
      return (
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 sm:p-4">
          {offlineBanner}
          <PredictionHistory
            history={predictions.history}
            loading={predictions.loading}
            error={predictions.error}
            isAuthenticated={isAuthenticated}
          />
        </div>
      );
    }

    if (activeSection === "summary") {
      return (
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 sm:p-4">
          {offlineBanner}
          <InningsSummaryCard summaries={inningsSummaries} showEmptyState />
        </div>
      );
    }

    return null;
  };

  return (
    <>
      <DashboardLayout
        navbar={
          <DashboardNavbar
            connectionStatus={connectionStatus}
            reconnectAttempt={reconnectAttempt}
            isOfflineMode={isOfflineMode}
            lastUpdated={lastUpdated}
            onReconnect={retry}
            wicketAlertsEnabled={wicketAlerts.enabled}
            onToggleWicketAlerts={wicketAlerts.toggle}
            chatOpen={chatOpen}
            unreadCount={unreadCount}
            onToggleChat={() => setChatOpen((prev) => !prev)}
          />
        }
        scoreboard={
          <CompactScoreboard
            match={match}
            isOffline={isOfflineMode}
            connectionStatus={connectionStatus}
          />
        }
        sidebar={
          <DashboardSidebar
            activeSection={activeSection}
            onSelectSection={setActiveSection}
            collapsed={sidebarCollapsed}
            onToggleCollapse={toggleSidebar}
            hasSummaries={inningsSummaries.length > 0}
          />
        }
        chatSidebar={
          <ChatSidebar
            open={chatOpen}
            onClose={() => setChatOpen(false)}
            chatProps={chatProps}
          />
        }
        mobileNav={
          <MobileNavigation
            activeSection={activeSection}
            onSelectSection={setActiveSection}
            hasSummaries={inningsSummaries.length > 0}
          />
        }
      >
        {renderSectionContent()}
      </DashboardLayout>

      {/* In-app wicket alert toast */}
      {wicketAlerts.alert && (
        <div
          role="status"
          aria-live="polite"
          className="kb-drawer-shadow animate-fade-in fixed left-1/2 top-[68px] z-50 flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 items-center gap-2.5 rounded-[12px] border border-red-500/40 bg-kb-surface px-3 py-2.5"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-kb-danger text-xs font-black text-white">
            W
          </span>
          <div className="min-w-0 flex-1 text-xs">
            <p className="font-bold text-kb-danger-text">
              Wicket! ({wicketAlerts.alert.over})
            </p>
            <p className="truncate text-kb-text">
              {wicketAlerts.alert.batter} out &bull; {wicketAlerts.alert.score}
            </p>
          </div>
          <button
            type="button"
            onClick={wicketAlerts.dismiss}
            aria-label="Dismiss wicket alert"
            className="rounded p-1 text-kb-muted hover:text-kb-text"
          >
            <CloseIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Floating AI Match Assistant */}
      <AIAssistantDrawer
        open={aiDrawerOpen}
        onOpen={() => setAiDrawerOpen(true)}
        onClose={() => setAiDrawerOpen(false)}
        chatOpen={chatOpen}
        askProps={askProps}
      />
    </>
  );
}
