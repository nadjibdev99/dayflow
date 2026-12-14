import Icon from "./Icon";

export default function NoteList({ notes, selectedId, search, onSearch, subject, onSubject, subjects, onSelect }) {
  return (
    <>
      <div className="note-filters">
        <input
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Search notes…"
          aria-label="Search notes"
        />
        <select value={subject} onChange={(e) => onSubject(e.target.value)} aria-label="Subject">
          <option value="">All subjects</option>
          {subjects.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {notes.length === 0 && (
        <div className="note-list-empty">
          <Icon name="notes" />
          <span>{search || subject ? "No notes match these filters." : "Your notes will appear here."}</span>
        </div>
      )}

      <ul className="note-items">
        {notes.map((note) => (
          <li key={note._id}>
            <button
              type="button"
              className={`note-item${note._id === selectedId ? " is-active" : ""}`}
              aria-current={note._id === selectedId ? "true" : undefined}
              onClick={() => onSelect(note._id)}
            >
              <span className="note-item-title">
                {note.isPinned && <Icon name="pin" />}
                {note.title || "Untitled"}
              </span>
              <span className="note-item-subject">{note.subject || "No subject"}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}