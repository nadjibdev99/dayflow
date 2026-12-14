import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api/axios";
import Navbar from "../components/Navbar";
import TaskForm from "../components/TaskForm";
import TaskItem from "../components/TaskItem";
import useHotkeys from "../hooks/useHotkeys";
import { useTimer } from "../context/TimerContext";
import { useToast } from "../context/ToastContext";
import { todayString, weekStartString, weekEndString } from "../utils/date";

const FILTERS = ["today", "upcoming", "completed"];

export default function Tasks() {
  const [filter, setFilter] = useState("today");
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [focusMinutes, setFocusMinutes] = useState({});
  const [focusStatsError, setFocusStatsError] = useState("");
  const inputRef = useRef(null);
  const navigate = useNavigate();
  const { startTaskFocus } = useTimer();
  const { show } = useToast();

  const fetchTasks = useCallback(async () => {
    try {
      setError("");
      const { data } = await api.get("/tasks", { params: { filter, today: todayString() } });
      setTasks(data.tasks);
    } catch (err) {
      setError(err.response?.data?.message || "Could not load tasks");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  const loadFocusStats = useCallback(async () => {
    try {
      const { data } = await api.get("/sessions/stats", {
        params: { today: todayString(), weekStart: weekStartString(), weekEnd: weekEndString() },
      });
      setFocusMinutes(Object.fromEntries(data.byTask.map(({ taskId, minutes }) => [taskId, minutes])));
      setFocusStatsError("");
    } catch {
      setFocusStatsError("Could not load tracked focus time");
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    fetchTasks();
  }, [fetchTasks]);

  useEffect(() => {
    loadFocusStats();
  }, [loadFocusStats]);

  useHotkeys("t", () => inputRef.current?.focus());

  const run = async (request, errorMessage) => {
    try {
      await request();
      fetchTasks();
    } catch (err) {
      setError(err.response?.data?.message || errorMessage);
    }
  };

  const addTask = (task) => run(() => api.post("/tasks", task), "Could not add task");
  const toggleTask = (task) =>
    run(() => api.put(`/tasks/${task._id}`, { isCompleted: !task.isCompleted }), "Could not update task");
  const changePriority = (task, priority) =>
    run(() => api.put(`/tasks/${task._id}`, { priority }), "Could not update task priority");
  const focusTask = (task) => {
    if (startTaskFocus(task)) navigate("/pomodoro");
  };

  const deleteTask = async (task) => {
    try {
      await api.delete(`/tasks/${task._id}`);
      fetchTasks();
      show(`"${task.title}" deleted`, {
        label: "Undo",
        onClick: async () => {
          try {
            await api.put(`/tasks/${task._id}/restore`);
            fetchTasks();
          } catch (err) {
            setError(err.response?.data?.message || "Could not restore task");
          }
        },
      });
    } catch (err) {
      setError(err.response?.data?.message || "Could not delete task");
    }
  };

  return (
    <>
      <Navbar />
      <main className="page tasks-page">
        <div className="page-header">
          <div>
            <h1>Tasks</h1>
            <p>Plan the next step. Press <kbd>T</kbd> to add a task.</p>
          </div>
        </div>

        <section className="card">
          <TaskForm onAdd={addTask} inputRef={inputRef} />

          <div className="tabs">
            {FILTERS.map((f) => (
              <button key={f} className={`tab${filter === f ? " is-active" : ""}`} onClick={() => setFilter(f)}>
                {f[0].toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>

          {error && <div className="error-box">{error}</div>}
          {focusStatsError && <div className="error-box">{focusStatsError}</div>}
          {loading && <div className="skeleton" style={{ height: 24, marginTop: 12 }} />}
          {!loading && tasks.length === 0 && <div className="empty">No tasks here.</div>}

          <ul className="task-list">
            {tasks.map((task) => (
              <TaskItem
                key={task._id}
                task={task}
                showDate={filter === "upcoming" || filter === "completed"}
                focusedMinutes={focusMinutes[task._id] || 0}
                onToggle={toggleTask}
                onPriorityChange={changePriority}
                onDelete={deleteTask}
                onFocus={focusTask}
              />
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}