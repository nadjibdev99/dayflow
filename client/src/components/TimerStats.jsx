import { useEffect, useState } from "react";
import api from "../api/axios";
import Icon from "./Icon";
import { useTimer, MIN_SAVE_MINUTES } from "../context/TimerContext";
import { syncSessions } from "../utils/sessionQueue";
import {
  formatMinutes,
  todayString,
  weekEndString,
  weekStartString,
} from "../utils/date";

const sessionsText = (n) => `${n} session${n === 1 ? "" : "s"}`;

const sessionDate = (date) => {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
};

const groupSessions = (sessions) => {
  const groups = new Map();
  for (const session of sessions) {
    const title = (session.label || "").trim();
    const groupKey = `${session.date}:${title.toLowerCase()}`;
    const group = groups.get(groupKey);
    if (group) {
      group.duration += session.duration;
      group.sessions.push(session);
    } else {
      groups.set(groupKey, { ...session, groupKey, duration: session.duration, sessions: [session] });
    }
  }
  return [...groups.values()].sort(
    (a, b) => b.date.localeCompare(a.date) || b.completedAt.localeCompare(a.completedAt)
  );
};

export default function TimerStats() {
  const { syncTick } = useTimer();
  const [stats, setStats] = useState(null);
  const [failed, setFailed] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState("");
  const [editError, setEditError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await syncSessions();
        const { data } = await api.get("/sessions/stats", {
          params: { today: todayString(), weekStart: weekStartString(), weekEnd: weekEndString() },
        });
        if (alive) {
          setStats(data);
          setFailed(false);
        }
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [syncTick]);

  const startEditing = (session) => {
    setEditingId(session.groupKey);
    setDraft(session.label || "");
    setEditError("");
  };

  const cancelEditing = () => {
    setEditingId(null);
    setDraft("");
    setEditError("");
  };

  const saveTitle = async (session) => {
    if (saving) return;
    setSaving(true);
    setEditError("");
    try {
      const { data } = await api.put("/sessions/group-label", {
        date: session.date,
        from: session.label || "",
        to: draft,
      });
      const oldLabel = (session.label || "").trim().toLowerCase();
      setStats((current) =>
        current
          ? {
              ...current,
              sessions: current.sessions.map((item) =>
                item.date === session.date &&
                (item.label || "").trim().toLowerCase() === oldLabel
                  ? { ...item, label: data.label }
                  : item
              ),
            }
          : current
      );
      cancelEditing();
    } catch {
      setEditError("Could not rename this session. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <aside className="timer-sidebar" aria-label="Session overview">
      <div className="timer-summary">
        <article className="timer-summary-card">
          <div className="timer-summary-top">
            <span className="stat-label">Today</span>
            <span className="stat-icon"><Icon name="clock" /></span>
          </div>
          <div className="timer-summary-count">
            {stats ? sessionsText(stats.todayCount) : "…"}
          </div>
          <div className="stat-sub">
            {stats ? `${formatMinutes(stats.today)} focused` : "Loading your progress"}
          </div>
        </article>

        <article className="timer-summary-card">
          <div className="timer-summary-top">
            <span className="stat-label">This week</span>
            <span className="stat-icon"><Icon name="flame" /></span>
          </div>
          <div className="timer-summary-count">
            {stats ? sessionsText(stats.weekCount) : "…"}
          </div>
          <div className="stat-sub">
            {stats ? `${formatMinutes(stats.week)} focused` : "Loading your progress"}
          </div>
        </article>
      </div>

      <section className="session-card" aria-labelledby="session-list-title">
        <div className="session-card-heading">
          <div>
            <h2 id="session-list-title">Sessions this week</h2>
            <p className="muted">Your recent focus history</p>
          </div>
          {stats && <span className="session-count">{stats.weekCount}</span>}
        </div>

        {failed ? (
          <p className="session-empty" role="status">Could not load your sessions. Please try again.</p>
        ) : !stats ? (
          <p className="session-empty" role="status">Loading sessions…</p>
        ) : stats.sessions.length === 0 ? (
          <p className="session-empty">No focus sessions yet this week. They’ll appear here when saved.</p>
        ) : (
          <ul className="session-list">
            {groupSessions(stats.sessions).map((session) => (
              <li className="session-row" key={session.groupKey}>
                <span className="session-marker"><Icon name="check" /></span>
                <span className="session-info">
                  {editingId === session.groupKey ? (
                    <>
                      <input
                        autoFocus
                        className="session-title-input"
                        aria-label="Session title"
                        maxLength={100}
                        placeholder="Session title"
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            saveTitle(session);
                          }
                          if (e.key === "Escape") cancelEditing();
                        }}
                      />
                      {editError && <span className="session-edit-error" role="alert">{editError}</span>}
                    </>
                  ) : (
                    <strong>{session.label || "Focus session"}</strong>
                  )}
                  <span>
                    {sessionDate(session.date)}
                    {session.sessions.length > 1 && ` · ${session.sessions.length} sessions`}
                  </span>
                </span>
                <span className="session-duration">{formatMinutes(session.duration)}</span>
                {editingId === session.groupKey ? (
                  <span className="session-edit-actions">
                    <button
                      className="session-edit-button"
                      type="button"
                      disabled={saving}
                      onClick={() => saveTitle(session)}
                    >
                      {saving ? "Saving…" : "Save"}
                    </button>
                    <button
                      className="session-edit-button"
                      type="button"
                      disabled={saving}
                      onClick={cancelEditing}
                    >
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button
                    className="session-edit-button"
                    type="button"
                    aria-label={`Rename ${session.label || "focus session"}`}
                    title="Rename session"
                    onClick={() => startEditing(session)}
                  >
                    <Icon name="edit" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="muted timer-rule">
        A session counts when the timer finishes. Resetting after {MIN_SAVE_MINUTES} minutes or more
        saves the time you focused.
      </p>
    </aside>
  );
}
