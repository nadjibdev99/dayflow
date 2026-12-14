import { useEffect, useRef, useState } from "react";
import api from "../api/axios";
import Icon from "./Icon";

const SAVE_DELAY = 1000;

export default function NoteEditor({ note, tasks, taskOptionsError, onSaved, onDelete, onBack, titleRef }) {
  const [form, setForm] = useState({
    title: note.title,
    content: note.content,
    subject: note.subject,
    taskId: typeof note.taskId === "string" ? note.taskId : note.taskId?._id || "",
  });
  const [status, setStatus] = useState("saved"); // saved | pending | saving | error

  const formRef = useRef(form);
  const timerRef = useRef(null);
  const savePromiseRef = useRef(null);
  const dirtyRef = useRef(false);

  const save = async () => {
    clearTimeout(timerRef.current);
    if (savePromiseRef.current) {
      const saved = await savePromiseRef.current;
      if (!saved) return false;
      return save();
    }
    if (!dirtyRef.current) return true;

    dirtyRef.current = false;
    setStatus("saving");
    const request = (async () => {
      try {
        const { data } = await api.put(`/notes/${note._id}`, formRef.current);
        onSaved(data.note);
        if (!dirtyRef.current) setStatus("saved");
        return true;
      } catch {
        dirtyRef.current = true;
        setStatus("error");
        return false;
      }
    })();
    savePromiseRef.current = request;
    const saved = await request;
    if (savePromiseRef.current === request) savePromiseRef.current = null;
    return saved;
  };

  const saveRef = useRef(save);
  saveRef.current = save;

  const handleChange = (e) => {
    const next = { ...formRef.current, [e.target.name]: e.target.value };
    formRef.current = next;
    setForm(next);

    dirtyRef.current = true;
    setStatus("pending");
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => saveRef.current(), SAVE_DELAY);
  };

  const handleDelete = async () => {
    if (await saveRef.current()) onDelete(note._id);
  };

  // leaving this note (or the page) saves pending changes first
  useEffect(() => {
    return () => {
      if (dirtyRef.current) saveRef.current();
    };
  }, []);

  useEffect(() => {
    const warn = (e) => {
      if (dirtyRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const togglePin = async () => {
    try {
      const { data } = await api.put(`/notes/${note._id}`, { isPinned: !note.isPinned });
      onSaved(data.note);
    } catch {
      setStatus("error");
    }
  };

  const statusText = {
    saved: "Saved",
    pending: "Unsaved changes…",
    saving: "Saving…",
    error: "Not saved. Will retry when you type",
  }[status];
  const linkedTaskIsUnavailable =
    note.taskId &&
    typeof note.taskId === "object" &&
    !tasks.some((task) => task._id === note.taskId._id);

  return (
    <div className="editor">
      <div className="editor-top">
        <button className="btn back-btn" onClick={onBack}>← Notes</button>
      </div>

      <input
        ref={titleRef}
        className="bare note-title"
        name="title"
        value={form.title}
        onChange={handleChange}
        placeholder="Untitled"
        aria-label="Title"
      />
      <input
        className="bare note-subject"
        name="subject"
        value={form.subject}
        onChange={handleChange}
        placeholder="Add a subject (study, work, ideas…)"
        aria-label="Subject"
      />
      <label className="note-task-link">
        <span>Related task</span>
        <select
          className="note-task-select"
          name="taskId"
          value={form.taskId}
          onChange={handleChange}
          aria-label="Related task"
        >
          <option value="">No related task</option>
          {linkedTaskIsUnavailable && (
            <option value={note.taskId._id}>{note.taskId.title}</option>
          )}
          {tasks.map((task) => (
            <option key={task._id} value={task._id}>{task.title}</option>
          ))}
        </select>
      </label>
      {taskOptionsError && <span className="note-task-error">{taskOptionsError}</span>}
      <textarea
        className="bare note-body"
        name="content"
        value={form.content}
        onChange={handleChange}
        placeholder="Start writing…"
        aria-label="Content"
      />

      <div className="editor-bar">
        <span className={`save-status ${status}`}>{statusText}</span>
        <span style={{ display: "flex", gap: 6 }}>
          <button className="btn" onClick={togglePin}>
            <Icon name="pin" /> {note.isPinned ? "Unpin" : "Pin"}
          </button>
          <button className="icon-btn danger" onClick={handleDelete} aria-label="Delete note" title="Delete note">
            <Icon name="trash" />
          </button>
        </span>
      </div>
    </div>
  );
}