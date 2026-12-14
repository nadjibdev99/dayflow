import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api/axios";
import Navbar from "../components/Navbar";
import Icon from "../components/Icon";
import LabelRow from "../components/LabelRow";
import { useAuth } from "../context/AuthContext";
import { MODE_LABELS, useTimer } from "../context/TimerContext";
import { syncSessions } from "../utils/sessionQueue";
import { todayString, weekStartString, weekEndString, formatMinutes } from "../utils/date";

const greeting = () => {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
};

const todayLabel = () =>
  new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

export default function Dashboard() {
  const { user, updatePreferences } = useAuth();
  const navigate = useNavigate();
  const {
    mode: timerMode,
    status: timerStatus,
    timeText,
    label: timerLabel,
    taskId: timerTaskId,
    startTaskFocus,
  } = useTimer();

  const [stats, setStats] = useState(null);
  const [statsError, setStatsError] = useState("");
  const [tasks, setTasks] = useState(null);
  const [tasksError, setTasksError] = useState("");
  const [notes, setNotes] = useState(null);
  const [notesError, setNotesError] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newTaskIsFocus, setNewTaskIsFocus] = useState(false);
  const [goalHours, setGoalHours] = useState(
    user.weeklyFocusGoal ? String(user.weeklyFocusGoal / 60) : ""
  );
  const [goalEditing, setGoalEditing] = useState(!user.weeklyFocusGoal);
  const [goalSaving, setGoalSaving] = useState(false);
  const [goalError, setGoalError] = useState("");

  const loadStats = useCallback(async () => {
    try {
      await syncSessions();
      const { data } = await api.get("/sessions/stats", {
        params: { today: todayString(), weekStart: weekStartString(), weekEnd: weekEndString() },
      });
      setStats(data);
      setStatsError("");
    } catch {
      setStatsError("Could not load stats");
    }
  }, []);

  const loadTasks = useCallback(async () => {
    try {
      const { data } = await api.get("/tasks", { params: { filter: "today", today: todayString() } });
      setTasks(data.tasks);
      setTasksError("");
    } catch {
      setTasksError("Could not load tasks");
    }
  }, []);

  const loadNotes = useCallback(async () => {
    try {
      const { data } = await api.get("/notes", { params: { pinned: true } });
      setNotes(data.notes.slice(0, 5));
      setNotesError("");
    } catch {
      setNotesError("Could not load notes");
    }
  }, []);

  useEffect(() => {
    loadStats();
    loadTasks();
    loadNotes();
  }, [loadStats, loadTasks, loadNotes]);

  const toggleTask = async (task) => {
    setTasks((prev) => prev.map((t) => (t._id === task._id ? { ...t, isCompleted: !t.isCompleted } : t)));
    try {
      await api.put(`/tasks/${task._id}`, { isCompleted: !task.isCompleted });
    } catch {
      setTasksError("Could not update task");
      loadTasks();
    }
  };

  const focusTask = (task) => {
    if (startTaskFocus(task)) navigate("/pomodoro");
  };

  const addTask = async (e) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    const isFocusTask = newTaskIsFocus;
    setNewTitle("");
    setNewTaskIsFocus(false);
    try {
      await api.post("/tasks", {
        title,
        priority: "medium",
        dueDate: todayString(),
        isFocusTask,
      });
      loadTasks();
    } catch {
      setTasksError("Could not add task");
      setNewTitle(title);
      setNewTaskIsFocus(isFocusTask);
    }
  };

  const saveWeeklyGoal = async (e) => {
    e.preventDefault();
    const hours = Number(goalHours);
    const minutes = Math.round(hours * 60);
    if (!Number.isFinite(hours) || minutes < 30 || minutes > 10080) {
      setGoalError("Choose a goal between 0.5 and 168 hours.");
      return;
    }

    setGoalSaving(true);
    setGoalError("");
    try {
      await updatePreferences({ weeklyFocusGoal: minutes });
      setGoalEditing(false);
    } catch (err) {
      setGoalError(err.response?.data?.message || "Could not save your weekly goal");
    } finally {
      setGoalSaving(false);
    }
  };

  const removeWeeklyGoal = async () => {
    setGoalSaving(true);
    setGoalError("");
    try {
      await updatePreferences({ weeklyFocusGoal: null });
      setGoalHours("");
      setGoalEditing(true);
    } catch (err) {
      setGoalError(err.response?.data?.message || "Could not remove your weekly goal");
    } finally {
      setGoalSaving(false);
    }
  };

  const renameLabel = async (from, to) => {
    try {
      await api.put("/sessions/relabel", {
        from,
        to,
        weekStart: weekStartString(),
        weekEnd: weekEndString(),
      });

      // update the screen right away (rows with the same new name are merged)
      setStats((prev) => {
        if (!prev) return prev;
        const totals = new Map();
        for (const l of prev.byLabel) {
          const key = l.label === from ? to : l.label;
          totals.set(key, (totals.get(key) || 0) + l.minutes);
        }
        const byLabel = [...totals]
          .map(([label, minutes]) => ({ label, minutes }))
          .sort((a, b) => b.minutes - a.minutes);
        return { ...prev, byLabel };
      });

      loadStats(); // confirm with the server
    } catch (err) {
      setStatsError("Could not rename the label");
      throw err;
    }
  };

  const done = tasks ? tasks.filter((t) => t.isCompleted).length : 0;
  const total = tasks ? tasks.length : 0;
  const percent = total ? Math.round((done / total) * 100) : 0;

  const streak = stats?.streak || 0;
  const focusActionLabel =
    timerStatus === "running"
      ? `Continue · ${timeText}`
      : timerStatus === "paused"
        ? `Resume · ${timeText}`
        : timerTaskId
          ? "Start task focus"
          : timerMode === "focus"
            ? "Start focus"
            : "Open timer";

  return (
    <>
      <Navbar />
      <main className="page dashboard-page">
        <div className="page-header">
          <div>
            <h1>
              {greeting()}, {user.name}
            </h1>
            <p>{todayLabel()}</p>
          </div>
          <Link to="/pomodoro" className="btn btn-primary">
            <Icon name={timerStatus === "idle" ? "play" : "clock"} /> {focusActionLabel}
          </Link>
        </div>

        {statsError && <div className="error-box">{statsError}</div>}

        {(timerStatus !== "idle" || timerTaskId) && (
          <Link to="/pomodoro" className="dashboard-current-focus">
            <span className="dashboard-focus-icon"><Icon name="clock" /></span>
            <span className="dashboard-focus-details">
              <strong>{timerMode === "focus" ? timerLabel || "Focus session" : MODE_LABELS[timerMode]}</strong>
              <span>
                {timerStatus === "running"
                  ? `${MODE_LABELS[timerMode]} in progress`
                  : timerStatus === "paused"
                    ? `${MODE_LABELS[timerMode]} paused`
                    : "Ready to start"}{" "}
                · {timeText} remaining
              </span>
            </span>
            <span className="dashboard-focus-action">
              {timerStatus === "paused" ? "Resume" : timerStatus === "running" ? "Continue" : "Start"}
              <Icon name="play" />
            </span>
          </Link>
        )}

        <div className="stats">
          <div className="stat">
            <div className="stat-top">
              <span className="stat-label">Streak</span>
              <span className="stat-icon"><Icon name="flame" /></span>
            </div>
            <div className="stat-value">
              {!stats ? "…" : streak > 0 ? `${streak} day${streak > 1 ? "s" : ""}` : "0 days"}
            </div>
            <div className="stat-sub">
              {!stats ? "" : streak > 0 ? "Keep it going" : "Finish a focus session to start"}
            </div>
          </div>

          <div className="stat">
            <div className="stat-top">
              <span className="stat-label">Focus today</span>
              <span className="stat-icon"><Icon name="clock" /></span>
            </div>
            <div className="stat-value">{stats ? formatMinutes(stats.today) : "…"}</div>
            <div className="stat-sub">
              {stats ? `${stats.todayCount} sessions today · ${formatMinutes(stats.week)} this week` : ""}
            </div>
          </div>

          <div className="stat">
            <div className="stat-top">
              <span className="stat-label">Tasks done</span>
              <span className="stat-icon"><Icon name="check" /></span>
            </div>
            <div className="stat-value">{tasks ? `${done} / ${total}` : "…"}</div>
            <div className="progress"><span style={{ width: `${percent}%` }} /></div>
          </div>
        </div>

        <div className="dash-grid">
          <section className="card">
            <div className="card-header">
              <h2><Link to="/tasks">Today's tasks</Link></h2>
              {tasks && total > 0 && <small>{percent}% complete</small>}
            </div>

            <form onSubmit={addTask} className="quick-add">
              <div className="quick-add-main">
                <Icon name="plus" />
                <input
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Add a task"
                  aria-label="Add a task"
                />
                <button className="btn btn-primary quick-add-submit" type="submit" disabled={!newTitle.trim()}>
                  Add
                </button>
              </div>
              <label className="task-focus-option">
                <input
                  type="checkbox"
                  checked={newTaskIsFocus}
                  onChange={(e) => setNewTaskIsFocus(e.target.checked)}
                />
                <span>Use the focus timer for this task</span>
              </label>
            </form>

            {tasksError && <div className="error-box">{tasksError}</div>}
            {!tasks && !tasksError && (
              <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
                <div className="skeleton" style={{ height: 24 }} />
                <div className="skeleton" style={{ height: 24 }} />
                <div className="skeleton" style={{ height: 24 }} />
              </div>
            )}
            {tasks && total === 0 && (
              <div className="empty">Nothing planned for today. Add your first task above.</div>
            )}
            {tasks && total > 0 && done === total && (
              <p className="muted" style={{ margin: "10px 0 0" }}>All done for today 🎉</p>
            )}

            <ul className="task-list">
              {tasks?.map((task) => (
                <li key={task._id} className={`task dashboard-task-row${task.isCompleted ? " is-done" : ""}`}>
                  <input
                    type="checkbox"
                    checked={task.isCompleted}
                    onChange={() => toggleTask(task)}
                    aria-label={`Mark "${task.title}" as done`}
                  />
                  <span className="task-title">{task.title}</span>
                  <span className={`dashboard-priority ${task.priority}`} title={`${task.priority} priority`}>
                    <span aria-hidden="true" />
                    {task.priority}
                  </span>
                  <span className="dashboard-due-slot">
                    {task.dueDate && task.dueDate < todayString() && (
                      <span className="dashboard-due is-overdue">Overdue</span>
                    )}
                  </span>
                  <span className="dashboard-task-action-slot">
                    {task.isFocusTask && !task.isCompleted && (
                      <button
                        className="icon-btn task-focus dashboard-task-focus"
                        type="button"
                        onClick={() => focusTask(task)}
                        aria-label={`Focus on "${task.title}"`}
                        title="Focus on this task"
                      >
                        <Icon name="play" />
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <div className="stack">
            <section className="card">
              <div className="card-header">
                <h2><Link to="/notes">Pinned notes</Link></h2>
              </div>
              {notesError && <div className="error-box">{notesError}</div>}
              {notes && notes.length === 0 && (
                <p className="muted" style={{ margin: 0 }}>Pin a note to keep it here.</p>
              )}
              <div className="chips">
                {notes?.map((note) => (
                  <Link key={note._id} to={`/notes?open=${note._id}`} className="chip">
                    <Icon name="pin" /> {note.title || "Untitled"}
                  </Link>
                ))}
              </div>
            </section>

            <section className="card weekly-goal-card">
              <div className="card-header">
                <h2>Weekly focus goal</h2>
                {!goalEditing && (
                  <button className="goal-edit-btn" onClick={() => setGoalEditing(true)}>
                    Edit
                  </button>
                )}
              </div>
              {goalEditing ? (
                <form onSubmit={saveWeeklyGoal}>
                  <div className="goal-field">
                    <label htmlFor="weekly-focus-goal">Goal in hours per week</label>
                    <span className="goal-input-row">
                      <input
                        id="weekly-focus-goal"
                        type="number"
                        min="0.5"
                        max="168"
                        step="0.5"
                        value={goalHours}
                        onChange={(e) => setGoalHours(e.target.value)}
                        aria-label="Weekly focus goal in hours"
                      />
                      <button className="btn btn-primary" disabled={goalSaving}>
                        {goalSaving ? "Saving…" : "Save goal"}
                      </button>
                    </span>
                  </div>
                  {user.weeklyFocusGoal && (
                    <div className="goal-secondary-actions">
                      <button type="button" className="goal-edit-btn" disabled={goalSaving} onClick={removeWeeklyGoal}>
                        Remove goal
                      </button>
                      <button type="button" className="goal-edit-btn" disabled={goalSaving} onClick={() => setGoalEditing(false)}>
                        Cancel
                      </button>
                    </div>
                  )}
                  {goalError && <p className="goal-error" role="alert">{goalError}</p>}
                </form>
              ) : (
                <>
                  <div className="goal-progress-copy">
                    <strong>{stats ? formatMinutes(stats.week) : "…"}</strong>
                    <span>of {formatMinutes(user.weeklyFocusGoal)}</span>
                  </div>
                  <div
                    className="progress weekly-goal-progress"
                    role="progressbar"
                    aria-label="Weekly focus goal progress"
                    aria-valuemin="0"
                    aria-valuemax={user.weeklyFocusGoal}
                    aria-valuenow={Math.min(stats?.week || 0, user.weeklyFocusGoal)}
                  >
                    <span
                      style={{
                        width: `${Math.min(100, Math.round(((stats?.week || 0) / user.weeklyFocusGoal) * 100))}%`,
                      }}
                    />
                  </div>
                  <p className="muted weekly-goal-sub">
                    {stats
                      ? `${Math.round((stats.week / user.weeklyFocusGoal) * 100)}% of your weekly goal`
                      : "Loading this week’s progress"}
                  </p>
                </>
              )}
            </section>

            {stats && stats.byLabel.length > 0 && (
              <section className="card">
                <div className="card-header">
                  <h2><Link to="/pomodoro">This week</Link></h2>
                  <small>{formatMinutes(stats.week)} total</small>
                </div>
                {stats.byLabel.map((l) => (
                  <LabelRow
                    key={l.label || "none"}
                    label={l.label}
                    minutes={l.minutes}
                    onRename={renameLabel}
                  />
                ))}
              </section>
            )}
          </div>
        </div>
      </main>
    </>
  );
}