import { useState } from "react";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { useTimer } from "../context/TimerContext";
import { useToast } from "../context/ToastContext";

export default function TaskCompletionPrompt() {
  const { user, loading } = useAuth();
  const { taskPrompt, dismissTaskPrompt } = useTimer();
  const { show } = useToast();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  if (loading || !user || !taskPrompt || taskPrompt.userId !== user.id) return null;

  const markComplete = async () => {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await api.put(`/tasks/${taskPrompt.taskId}`, { isCompleted: true });
      dismissTaskPrompt();
      show(`Task completed: ${taskPrompt.title}`);
    } catch (err) {
      setError(err.response?.data?.message || "Could not update this task. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="task-completion-backdrop">
      <section
        className="task-completion-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-completion-title"
      >
        <span className="task-completion-icon" aria-hidden="true">✓</span>
        <h2 id="task-completion-title">Focus session complete</h2>
        <p>
          Would you like to mark <strong>{taskPrompt.title}</strong> as complete?
        </p>
        {error && <p className="task-completion-error" role="alert">{error}</p>}
        <div className="task-completion-actions">
          <button className="btn" disabled={saving} onClick={dismissTaskPrompt}>
            Keep open
          </button>
          <button className="btn btn-primary" disabled={saving} onClick={markComplete}>
            {saving ? "Saving…" : "Mark complete"}
          </button>
        </div>
      </section>
    </div>
  );
}
