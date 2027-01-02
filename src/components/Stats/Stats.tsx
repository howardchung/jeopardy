import React, { useCallback, useEffect, useMemo, useState } from "react";
import { JeopardyTopBar } from "../TopBar/TopBar";
import { IconRefresh, IconStarFilled } from "../Icons";
import { serverPath } from "../../utils";
import styles from "./Stats.module.css";

interface PlayerSummary {
  id: string;
  name: string;
  score: number;
  connected: boolean;
  spectator: boolean;
  isHost: boolean;
  submitted?: boolean;
  answer?: string;
  judge?: boolean | null;
  wager?: number;
  buzzed?: boolean;
}

interface CurrentClueSummary {
  id: string;
  category: string;
  value: number;
  question?: string;
  answer?: string;
  dailyDouble: boolean;
}

interface RoomSummary {
  creationTime: string;
  lastUpdateTime?: string;
  roomId: string;
  rosterLength: number;
  playerCount?: number;
  spectatorCount?: number;
  round: RoundName;
  phase?: string;
  epNum?: string;
  airDate?: string;
  info?: string;
  cluesRemaining?: number;
  cluesTotal?: number;
  questionsAsked?: number;
  currentClue?: CurrentClueSummary;
  players?: PlayerSummary[];
  settings?: {
    enableAIJudge: boolean;
    enableAIVoices: boolean;
    allowMultipleCorrect: boolean;
    hasHost: boolean;
  };
  isPermaRoom?: boolean;
}

interface StatsResponse {
  uptime: number;
  roomCount: number;
  cpuUsage: number[];
  redisUsage?: string;
  memUsage: number;
  chatMessages?: number;
  currentUsers: number;
  newGamesLastDay?: number;
  customGamesLastDay?: number;
  humanJudgeLastDay?: number;
  bulkJudgeLastDay?: number;
  aiJudgeLastDay?: number;
  aiShortcutLastDay?: number;
  aiChatGptLastDay?: number;
  aiRefuseLastDay?: number;
  undoLastDay?: number;
  aiUndoLastDay?: number;
  aiVoiceLastDay?: number;
  savesLastDay?: number;
  jeopardyResults?: number;
  aiJudges?: number;
  rooms: RoomSummary[];
}

type RoomFilter = "inProgress" | "occupied" | "all";

function formatUptime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "—";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function formatBytes(bytes?: number | string): string {
  if (bytes === undefined || bytes === null || bytes === "") return "—";
  const num = Number(bytes);
  if (!Number.isFinite(num) || num < 0) return "—";
  if (num < 1024) return `${num} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let val = num / 1024;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(val >= 100 ? 0 : 1)} ${units[idx]}`;
}

function formatNumber(val?: number): string {
  if (val === undefined || val === null || !Number.isFinite(val)) return "—";
  return val.toLocaleString();
}

function formatScore(score: number): string {
  const abs = Math.abs(score).toLocaleString();
  return score < 0 ? `-$${abs}` : `$${abs}`;
}

function formatRelativeTime(iso?: string): string {
  if (!iso) return "—";
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return "—";
  if (ms < 5000) return "just now";
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  return `${days}d ago`;
}

function isRoomInProgress(room: RoomSummary): boolean {
  return room.round !== "start" && room.round !== "end";
}

function getRoundBadge(round: RoundName): { label: string; className: string } {
  switch (round) {
    case "jeopardy":
      return { label: "Jeopardy", className: styles.badgeRoundJeopardy };
    case "double":
      return { label: "Double J!", className: styles.badgeRoundDouble };
    case "triple":
      return { label: "Triple J!", className: styles.badgeRoundTriple };
    case "final":
      return { label: "Final J!", className: styles.badgeRoundFinal };
    case "end":
      return { label: "Ended", className: styles.badgeRoundEnd };
    case "start":
    default:
      return { label: "Idle", className: styles.badgeRoundIdle };
  }
}

function formatPhase(phase?: string): string {
  if (!phase) return "";
  return phase.charAt(0).toUpperCase() + phase.slice(1);
}

export const StatsPage = ({ statsKey }: { statsKey: string }) => {
  const [data, setData] = useState<StatsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [filter, setFilter] = useState<RoomFilter>("inProgress");
  const [search, setSearch] = useState("");

  const fetchStats = useCallback(async () => {
    if (!statsKey) {
      setAccessDenied(true);
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(
        `${serverPath}/stats?key=${encodeURIComponent(statsKey)}`,
      );
      if (res.status === 403) {
        setAccessDenied(true);
        setError("Access Denied: invalid or missing STATS_KEY.");
        setLoading(false);
        return;
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json: StatsResponse = await res.json();
      setData(json);
      setAccessDenied(false);
      setError(null);
      setLastUpdated(new Date());
    } catch (e: any) {
      setError(`Failed to load stats: ${e?.message ?? "network error"}`);
    } finally {
      setLoading(false);
    }
  }, [statsKey]);

  useEffect(() => {
    document.title = "Jeopardy! — Stats";
    fetchStats();
  }, [fetchStats]);

  useEffect(() => {
    if (!autoRefresh || accessDenied) return;
    const id = window.setInterval(fetchStats, 5000);
    return () => window.clearInterval(id);
  }, [autoRefresh, accessDenied, fetchStats]);

  const counts = useMemo(() => {
    const rooms = data?.rooms ?? [];
    const inProgress = rooms.filter(isRoomInProgress).length;
    const occupied = rooms.filter((r) => r.rosterLength > 0).length;
    const totalPlayers = rooms.reduce((acc, r) => acc + (r.playerCount ?? 0), 0);
    const totalSpectators = rooms.reduce(
      (acc, r) => acc + (r.spectatorCount ?? 0),
      0,
    );
    return {
      inProgress,
      occupied,
      all: rooms.length,
      totalPlayers,
      totalSpectators,
    };
  }, [data]);

  const filteredRooms = useMemo(() => {
    const rooms = data?.rooms ?? [];
    const q = search.trim().toLowerCase();
    const list = rooms.filter((room) => {
      if (filter === "inProgress" && !isRoomInProgress(room)) return false;
      if (filter === "occupied" && room.rosterLength === 0) return false;
      if (q) {
        const haystacks = [
          room.roomId,
          room.epNum ?? "",
          room.airDate ?? "",
          room.info ?? "",
          ...(room.players ?? []).map((p) => p.name),
        ];
        if (!haystacks.some((h) => h.toLowerCase().includes(q))) {
          return false;
        }
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const aActive = isRoomInProgress(a) ? 1 : 0;
      const bActive = isRoomInProgress(b) ? 1 : 0;
      if (bActive !== aActive) return bActive - aActive;
      if (b.rosterLength !== a.rosterLength) {
        return b.rosterLength - a.rosterLength;
      }
      const aTime = new Date(a.lastUpdateTime ?? a.creationTime).getTime();
      const bTime = new Date(b.lastUpdateTime ?? b.creationTime).getTime();
      return bTime - aTime;
    });
  }, [data, filter, search]);

  const jsonUrl = `${serverPath}/stats?key=${encodeURIComponent(statsKey)}`;
  const resultsUrl = `${serverPath}/jeopardyResults?key=${encodeURIComponent(statsKey)}`;
  const aiJudgesUrl = `${serverPath}/aiJudges?key=${encodeURIComponent(statsKey)}`;

  return (
    <div className={styles.page}>
      <JeopardyTopBar hideNewRoom />
      <main className={styles.container}>
        <div className={styles.header}>
          <div className={styles.headerTitleGroup}>
            <h1 className={styles.title}>
              <span
                className={`${styles.liveDot} ${
                  !autoRefresh || accessDenied ? styles.liveDotPaused : ""
                }`}
              />
              Server Stats
            </h1>
            <div className={styles.subtitle}>
              {lastUpdated
                ? `Last updated ${lastUpdated.toLocaleTimeString()}`
                : loading
                  ? "Loading server stats..."
                  : "Not connected"}
            </div>
          </div>

          <div className={styles.headerControls}>
            <label className="ui-switch">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
                disabled={accessDenied}
              />
              <span className="ui-switch-track">
                <span className="ui-switch-thumb" />
              </span>
              Auto-refresh (5s)
            </label>
            <button
              type="button"
              className="ui-btn ui-btn-sm ui-btn-grey"
              onClick={fetchStats}
              disabled={loading}
            >
              <IconRefresh size={16} />
              Refresh
            </button>
            {!accessDenied && statsKey && (
              <a
                href={jsonUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ui-btn ui-btn-sm ui-btn-grey"
              >
                Raw JSON
              </a>
            )}
          </div>
        </div>

        {error && (
          <div className={styles.errorBox}>
            <span>{error}</span>
            {!accessDenied && (
              <button
                type="button"
                className="ui-btn ui-btn-sm ui-btn-red"
                onClick={fetchStats}
              >
                Retry
              </button>
            )}
          </div>
        )}

        {data && (
          <>
            <section className={styles.kpiGrid}>
              <div className={styles.kpiCard}>
                <div className={styles.kpiLabel}>Online Users</div>
                <div className={styles.kpiValue}>
                  {formatNumber(data.currentUsers)}
                </div>
                <div className={styles.kpiSub}>
                  {formatNumber(counts.totalPlayers)} players ·{" "}
                  {formatNumber(counts.totalSpectators)} spectators
                </div>
              </div>

              <div className={styles.kpiCard}>
                <div className={styles.kpiLabel}>Games in Progress</div>
                <div className={styles.kpiValue}>
                  {formatNumber(counts.inProgress)}
                </div>
                <div className={styles.kpiSub}>
                  {formatNumber(counts.occupied)} occupied ·{" "}
                  {formatNumber(data.roomCount)} total rooms
                </div>
              </div>

              <div className={styles.kpiCard}>
                <div className={styles.kpiLabel}>Uptime</div>
                <div className={styles.kpiValue}>
                  {formatUptime(data.uptime)}
                </div>
                <div className={styles.kpiSub}>Node.js server process</div>
              </div>

              <div className={styles.kpiCard}>
                <div className={styles.kpiLabel}>Memory (RSS)</div>
                <div className={styles.kpiValue}>
                  {formatBytes(data.memUsage)}
                </div>
                <div className={styles.kpiSub}>
                  Redis: {formatBytes(data.redisUsage)}
                </div>
              </div>

              <div className={styles.kpiCard}>
                <div className={styles.kpiLabel}>CPU Load Avg</div>
                <div className={styles.kpiValue}>
                  {data.cpuUsage?.[0]?.toFixed(2) ?? "—"}
                </div>
                <div className={styles.kpiSub}>
                  1m / 5m / 15m:{" "}
                  {data.cpuUsage?.map((n) => n.toFixed(2)).join(" / ") ?? "—"}
                </div>
              </div>
            </section>

            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <h2 className={styles.sectionTitle}>Games in Progress</h2>
                <div className={styles.filterRow}>
                  <div className={styles.tabs}>
                    <button
                      type="button"
                      className={`${styles.tab} ${
                        filter === "inProgress" ? styles.tabActive : ""
                      }`}
                      onClick={() => setFilter("inProgress")}
                    >
                      In Progress
                      <span className={styles.tabCount}>
                        {counts.inProgress}
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`${styles.tab} ${
                        filter === "occupied" ? styles.tabActive : ""
                      }`}
                      onClick={() => setFilter("occupied")}
                    >
                      Occupied
                      <span className={styles.tabCount}>{counts.occupied}</span>
                    </button>
                    <button
                      type="button"
                      className={`${styles.tab} ${
                        filter === "all" ? styles.tabActive : ""
                      }`}
                      onClick={() => setFilter("all")}
                    >
                      All Rooms
                      <span className={styles.tabCount}>{counts.all}</span>
                    </button>
                  </div>

                  <div className={`ui-input-group ${styles.searchInput}`}>
                    <input
                      type="search"
                      placeholder="Filter rooms, episodes, players..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {filteredRooms.length === 0 ? (
                <div className={styles.emptyState}>
                  <div>
                    {search
                      ? "No rooms match your filter."
                      : filter === "inProgress"
                        ? "No games are currently in progress."
                        : filter === "occupied"
                          ? "No rooms currently have connected users."
                          : "No rooms exist yet."}
                  </div>
                  {filter !== "all" && counts.all > 0 && !search && (
                    <button
                      type="button"
                      className="ui-btn ui-btn-sm ui-btn-grey"
                      onClick={() => setFilter("all")}
                    >
                      View all {counts.all} rooms
                    </button>
                  )}
                </div>
              ) : (
                <div className={styles.gamesGrid}>
                  {filteredRooms.map((room) => {
                    const roomSlug = room.roomId.replace(/^\//, "");
                    const roundBadge = getRoundBadge(room.round);
                    const active = isRoomInProgress(room);
                    const total = room.cluesTotal ?? 0;
                    const remaining = room.cluesRemaining ?? 0;
                    const completed = Math.max(0, total - remaining);
                    const pct =
                      total > 0 ? Math.min(100, (completed / total) * 100) : 0;
                    const players = room.players ?? [];

                    return (
                      <article
                        key={room.roomId}
                        className={`${styles.gameCard} ${
                          active ? styles.gameCardActive : ""
                        }`}
                      >
                        <div className={styles.gameCardHeader}>
                          <div className={styles.roomTitleWrap}>
                            <a
                              href={`/?game=${encodeURIComponent(roomSlug)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={styles.roomLink}
                              title={`Open room ${roomSlug}`}
                            >
                              {roomSlug}
                            </a>
                            <div className={styles.episodeMeta}>
                              {room.epNum ? (
                                <span>
                                  {room.epNum === "Custom"
                                    ? "Custom Game"
                                    : `Ep #${room.epNum}`}
                                </span>
                              ) : (
                                <span>No episode loaded</span>
                              )}
                              {room.airDate && <span>· {room.airDate}</span>}
                              {room.info && <span>· {room.info}</span>}
                            </div>
                          </div>

                          <div className={styles.badges}>
                            {room.isPermaRoom && (
                              <span
                                className={`ui-badge ui-badge-xs ${styles.badgePerma}`}
                              >
                                Perma
                              </span>
                            )}
                            <span
                              className={`ui-badge ui-badge-xs ${roundBadge.className}`}
                            >
                              {roundBadge.label}
                            </span>
                            {room.phase &&
                              room.phase !== "idle" &&
                              room.phase !== "ended" && (
                                <span
                                  className={`ui-badge ui-badge-xs ${styles.badgePhase}`}
                                >
                                  {formatPhase(room.phase)}
                                </span>
                              )}
                          </div>
                        </div>

                        {active && total > 0 && (
                          <div className={styles.progressRow}>
                            <div className={styles.progressMeta}>
                              <span>
                                Board progress: {completed}/{total} clues
                              </span>
                              <span>
                                {room.questionsAsked ?? 0} total asked
                              </span>
                            </div>
                            <div className="ui-progress-root">
                              <div
                                className="ui-progress-bar"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: "var(--ui-gold)",
                                }}
                              />
                            </div>
                          </div>
                        )}

                        {room.currentClue && (
                          <div className={styles.clueBox}>
                            <div className={styles.clueHeader}>
                              <span>
                                {room.currentClue.category} · $
                                {room.currentClue.value.toLocaleString()}
                              </span>
                              {room.currentClue.dailyDouble && (
                                <span className={styles.dailyDoubleTag}>
                                  Daily Double
                                </span>
                              )}
                            </div>
                            {room.currentClue.question && (
                              <div className={styles.clueText}>
                                {room.currentClue.question}
                              </div>
                            )}
                            {room.currentClue.answer && (
                              <div className={styles.clueAnswer}>
                                Answer: {room.currentClue.answer}
                              </div>
                            )}
                          </div>
                        )}

                        <div className={styles.playersSection}>
                          <div className={styles.playersLabel}>
                            Players ({room.rosterLength} online
                            {players.length > room.rosterLength
                              ? ` / ${players.length} total`
                              : ""}
                            )
                          </div>
                          {players.length === 0 ? (
                            <div className={styles.muted}>No players</div>
                          ) : (
                            <div className={styles.playersList}>
                              {players.map((p) => {
                                const hasAnswerInfo =
                                  p.answer !== undefined ||
                                  p.submitted ||
                                  p.wager !== undefined;
                                return (
                                  <div
                                    key={p.id}
                                    className={`${styles.playerRow} ${
                                      !p.connected
                                        ? styles.playerRowDisconnected
                                        : ""
                                    }`}
                                  >
                                    <div className={styles.playerMainLine}>
                                      <div className={styles.playerIdentity}>
                                        <span
                                          className={`${styles.statusDot} ${
                                            p.connected
                                              ? styles.statusOnline
                                              : styles.statusOffline
                                          }`}
                                          title={
                                            p.connected
                                              ? "Connected"
                                              : "Disconnected"
                                          }
                                        />
                                        <span className={styles.playerName}>
                                          {p.name}
                                        </span>
                                        {p.isHost && (
                                          <IconStarFilled
                                            size={13}
                                            className={styles.hostIcon}
                                            title="Host"
                                          />
                                        )}
                                        {p.spectator && (
                                          <span className={styles.spectatorTag}>
                                            Spec
                                          </span>
                                        )}
                                      </div>
                                      {!p.spectator && (
                                        <span
                                          className={`${styles.playerScore} ${
                                            p.score < 0
                                              ? styles.playerScoreNegative
                                              : ""
                                          }`}
                                        >
                                          {formatScore(p.score)}
                                        </span>
                                      )}
                                    </div>
                                    {hasAnswerInfo && (
                                      <div className={styles.playerAnswerLine}>
                                        <span
                                          className={styles.playerAnswerText}
                                        >
                                          {p.answer
                                            ? `"${p.answer}"`
                                            : "(no answer)"}
                                        </span>
                                        <span
                                          className={styles.playerAnswerMeta}
                                        >
                                          {p.wager !== undefined && (
                                            <span className={styles.wagerTag}>
                                              Wager ${p.wager.toLocaleString()}
                                            </span>
                                          )}
                                          {p.judge === true && (
                                            <span
                                              className={`${styles.judgeTag} ${styles.judgeCorrect}`}
                                            >
                                              Correct
                                            </span>
                                          )}
                                          {p.judge === false && (
                                            <span
                                              className={`${styles.judgeTag} ${styles.judgeIncorrect}`}
                                            >
                                              Wrong
                                            </span>
                                          )}
                                          {p.judge === null && (
                                            <span
                                              className={`${styles.judgeTag} ${styles.judgeSkipped}`}
                                            >
                                              Skipped
                                            </span>
                                          )}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        <div className={styles.gameCardFooter}>
                          <div className={styles.featurePills}>
                            {room.settings?.enableAIJudge && (
                              <span className={styles.featurePill}>
                                AI Judge
                              </span>
                            )}
                            {room.settings?.enableAIVoices && (
                              <span className={styles.featurePill}>
                                AI Voices
                              </span>
                            )}
                            {room.settings?.allowMultipleCorrect && (
                              <span className={styles.featurePill}>
                                Multi-Correct
                              </span>
                            )}
                            {room.settings?.hasHost && (
                              <span className={styles.featurePill}>Host</span>
                            )}
                          </div>
                          <span
                            title={`Created: ${new Date(room.creationTime).toLocaleString()}`}
                          >
                            updated{" "}
                            {formatRelativeTime(
                              room.lastUpdateTime ?? room.creationTime,
                            )}
                          </span>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            <section className={styles.section}>
              <h2 className={styles.sectionTitle}>24-Hour & Storage Stats</h2>
              <div className={styles.statsGrid}>
                <div className={styles.panel}>
                  <div className={styles.panelHeader}>Games & Activity (24h)</div>
                  <table className="ui-table ui-table-striped">
                    <tbody>
                      <tr>
                        <td>New Games</td>
                        <td className={styles.statValueCell}>
                          {formatNumber(data.newGamesLastDay)}
                        </td>
                      </tr>
                      <tr>
                        <td>Custom Games</td>
                        <td className={styles.statValueCell}>
                          {formatNumber(data.customGamesLastDay)}
                        </td>
                      </tr>
                      <tr>
                        <td>Chat Messages</td>
                        <td className={styles.statValueCell}>
                          {formatNumber(data.chatMessages)}
                        </td>
                      </tr>
                      <tr>
                        <td>Room Saves</td>
                        <td className={styles.statValueCell}>
                          {formatNumber(data.savesLastDay)}
                        </td>
                      </tr>
                      <tr>
                        <td>AI Voice Clips</td>
                        <td className={styles.statValueCell}>
                          {formatNumber(data.aiVoiceLastDay)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className={styles.panel}>
                  <div className={styles.panelHeader}>Judging (24h)</div>
                  <table className="ui-table ui-table-striped">
                    <tbody>
                      <tr>
                        <td>Human Judge</td>
                        <td className={styles.statValueCell}>
                          {formatNumber(data.humanJudgeLastDay)}
                        </td>
                      </tr>
                      <tr>
                        <td>Bulk Judge</td>
                        <td className={styles.statValueCell}>
                          {formatNumber(data.bulkJudgeLastDay)}
                        </td>
                      </tr>
                      <tr>
                        <td>AI Judge (Total)</td>
                        <td className={styles.statValueCell}>
                          {formatNumber(data.aiJudgeLastDay)}
                        </td>
                      </tr>
                      <tr>
                        <td>AI Shortcut</td>
                        <td className={styles.statValueCell}>
                          {formatNumber(data.aiShortcutLastDay)}
                        </td>
                      </tr>
                      <tr>
                        <td>AI ChatGPT</td>
                        <td className={styles.statValueCell}>
                          {formatNumber(data.aiChatGptLastDay)}
                        </td>
                      </tr>
                      <tr>
                        <td>AI Refuse</td>
                        <td className={styles.statValueCell}>
                          {formatNumber(data.aiRefuseLastDay)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className={styles.panel}>
                  <div className={styles.panelHeader}>Undos & Redis Logs</div>
                  <table className="ui-table ui-table-striped">
                    <tbody>
                      <tr>
                        <td>Undos (24h)</td>
                        <td className={styles.statValueCell}>
                          {formatNumber(data.undoLastDay)}
                        </td>
                      </tr>
                      <tr>
                        <td>AI Undos (24h)</td>
                        <td className={styles.statValueCell}>
                          {formatNumber(data.aiUndoLastDay)}
                        </td>
                      </tr>
                      <tr>
                        <td>Saved Game Results</td>
                        <td className={styles.statValueCell}>
                          {data.jeopardyResults !== undefined ? (
                            <a
                              href={resultsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={styles.recordLink}
                            >
                              {formatNumber(data.jeopardyResults)}
                            </a>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td>AI Judge Records</td>
                        <td className={styles.statValueCell}>
                          {data.aiJudges !== undefined ? (
                            <a
                              href={aiJudgesUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={styles.recordLink}
                            >
                              {formatNumber(data.aiJudges)}
                            </a>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td>Redis Memory</td>
                        <td className={styles.statValueCell}>
                          {formatBytes(data.redisUsage)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
};
