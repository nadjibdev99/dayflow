import Icon from "./Icon";
import { formatMinutes } from "../utils/date";

const shortDate = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

export default function TaskItem({ task, showDate, focusedMinutes = 0, onToggle, onPriorityChange, onDelete, onFocus }) {
  return (
    <li className={`task task-list-row${task.isCompleted ? " is-done" : ""}`}>
      <input
        type="checkbox"
        checked={task.isCompleted}
        onChange={() => onToggle(task)}
        aria-label={`Mark "${task.title}" as done`}
      />

      <span className="task-title">{task.title}</span>

      <span className="task-meta">
        {showDate && task.dueDate && <span className="date-chip">{shortDate(task.dueDate)}</span>}
        {task.recurrence && task.recurrence !== "none" && (
          <span className="recurrence-chip">{task.recurrence}</span>
        )}
        {focusedMinutes > 0 && (
          <span className="task-focus-time">{formatMinutes(focusedMinutes)} focused</span>
        )}
      </span>
      <select
        className={`prio-select ${task.priority}`}
        value={task.priority}
        onChange={(e) => onPriorityChange(task, e.target.value)}
        aria-label={`Priority for ${task.title}`}
        title="Change priority"
      >
        <option value="low">Low</option>
        <option value="medium">Medium</option>
        <option value="high">High</option>
      </select>

      <div className="row-actions">
        {!task.isCompleted && task.isFocusTask && (
          <button
            className="icon-btn task-focus"
            onClick={() => onFocus(task)}
            aria-label={`Focus on "${task.title}"`}
            title="Focus on this task"
          >
            <Icon name="play" />
          </button>
        )}
        <button className="icon-btn danger" onClick={() => onDelete(task)} aria-label="Delete task" title="Delete">
          <Icon name="trash" />
        </button>
      </div>
    </li>
  );
}