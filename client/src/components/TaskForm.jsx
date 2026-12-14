import { useState } from "react";
import { todayString } from "../utils/date";

export default function TaskForm({ onAdd, inputRef }) {
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState("medium");
  const [dueDate, setDueDate] = useState(todayString());
  const [isFocusTask, setIsFocusTask] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onAdd({ title, priority, dueDate: dueDate || null, isFocusTask });
    setTitle("");
    setPriority("medium");
    setDueDate(todayString());
    setIsFocusTask(false);
  };

  return (
    <form onSubmit={handleSubmit} className="task-form">
      <input
        ref={inputRef}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="What needs to be done?"
        aria-label="Task title"
      />
      <div className="row">
        <div className="priority-field">
          <span className="priority-label">Priority</span>
          <div className="priority-picker" role="group" aria-label="Task priority">
            {["low", "medium", "high"].map((level) => (
              <button
                key={level}
                type="button"
                className={`priority-choice ${level}${priority === level ? " is-selected" : ""}`}
                aria-pressed={priority === level}
                onClick={() => setPriority(level)}
              >
                {level}
              </button>
            ))}
          </div>
        </div>
        <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} aria-label="Due date" />
        <button className="btn btn-primary" style={{ marginLeft: "auto" }}>Add task</button>
      </div>
      <label className="task-focus-option">
        <input
          type="checkbox"
          checked={isFocusTask}
          onChange={(e) => setIsFocusTask(e.target.checked)}
        />
        <span>Use the focus timer for this task</span>
      </label>
    </form>
  );
}