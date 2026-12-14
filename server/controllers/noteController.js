import mongoose from "mongoose";
import Note from "../models/Note.js";
import Task from "../models/Task.js";

// "c++" or "(" typed in search must not be treated as regex syntax
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// GET /api/notes?search=&subject=&pinned=true
export const getNotes = async (req, res) => {
  try {
    const { search = "", subject = "" } = req.query;

    const query = { user: req.user, deletedAt: null };
    if (req.query.taskId) {
      if (!mongoose.isValidObjectId(req.query.taskId)) {
        return res.status(400).json({ message: "Invalid task" });
      }
      const task = await Task.findOne({ _id: req.query.taskId, user: req.user }).select("_id");
      if (!task) return res.status(400).json({ message: "Invalid task" });
      query.taskId = task._id;
    }

    if (search.trim()) {
      query.title = { $regex: escapeRegex(search.trim()), $options: "i" };
    }
    if (subject.trim()) {
      query.subject = subject.trim().toLowerCase();
    }
    if (req.query.pinned === "true") {
      query.isPinned = true;
    }

    const [notes, subjects] = await Promise.all([
      Note.find(query).populate("taskId", "title").sort({ isPinned: -1, updatedAt: -1 }).lean(),
      Note.distinct("subject", { user: req.user, deletedAt: null, subject: { $ne: "" } }),
    ]);

    res.json({ notes, subjects: subjects.sort() });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};

// POST /api/notes
export const createNote = async (req, res) => {
  try {
    const { title, content, subject, taskId } = req.body;
    let linkedTaskId = null;
    if (taskId !== undefined && taskId !== null && taskId !== "") {
      if (typeof taskId !== "string" || !mongoose.isValidObjectId(taskId)) {
        return res.status(400).json({ message: "Invalid task" });
      }
      const task = await Task.findOne({ _id: taskId, user: req.user }).select("_id");
      if (!task) return res.status(400).json({ message: "Invalid task" });
      linkedTaskId = task._id;
    }
    const note = await Note.create({
      user: req.user,
      title,
      content,
      subject,
      taskId: linkedTaskId,
    });
    res.status(201).json({ note });
  } catch (err) {
    if (err.name === "ValidationError") {
      return res.status(400).json({ message: "Invalid data" });
    }
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};

// PUT /api/notes/:id  (auto-save and pin)
export const updateNote = async (req, res) => {
  try {
    const updates = {};
    for (const key of ["title", "content", "subject", "isPinned"]) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }
    if (req.body.taskId !== undefined) {
      if (req.body.taskId === null || req.body.taskId === "") {
        updates.taskId = null;
      } else {
        if (typeof req.body.taskId !== "string" || !mongoose.isValidObjectId(req.body.taskId)) {
          return res.status(400).json({ message: "Invalid task" });
        }
        const task = await Task.findOne({ _id: req.body.taskId, user: req.user }).select("_id");
        if (!task) return res.status(400).json({ message: "Invalid task" });
        updates.taskId = task._id;
      }
    }

    const note = await Note.findOneAndUpdate(
      { _id: req.params.id, user: req.user, deletedAt: null },
      updates,
      { new: true, runValidators: true }
    );

    if (!note) return res.status(404).json({ message: "Note not found" });
    res.json({ note });
  } catch (err) {
    if (err.name === "ValidationError" || err.name === "CastError") {
      return res.status(400).json({ message: "Invalid data" });
    }
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};

// DELETE /api/notes/:id
export const deleteNote = async (req, res) => {
  try {
    const note = await Note.findOneAndUpdate(
      {
        _id: req.params.id,
        user: req.user,
        deletedAt: null,
      },
      { deletedAt: new Date() },
      { new: true }
    );

    if (!note) return res.status(404).json({ message: "Note not found" });
    res.json({ message: "Note deleted" });
  } catch (err) {
    if (err.name === "CastError") {
      return res.status(400).json({ message: "Invalid id" });
    }
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};

// PUT /api/notes/:id/restore
export const restoreNote = async (req, res) => {
  try {
    const note = await Note.findOneAndUpdate(
      { _id: req.params.id, user: req.user, deletedAt: { $ne: null } },
      { deletedAt: null },
      { new: true }
    );

    if (!note) return res.status(404).json({ message: "Note not found or no longer available" });
    res.json({ note });
  } catch (err) {
    if (err.name === "CastError") {
      return res.status(400).json({ message: "Invalid id" });
    }
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};