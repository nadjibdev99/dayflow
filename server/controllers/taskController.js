import Task from "../models/Task.js";

const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };

const isValidDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || "");

const nextDueDate = (task) => {
  const today = new Date().toISOString().slice(0, 10);
  const anchor = task.dueDate || today;
  const next = new Date(`${anchor}T00:00:00.000Z`);

  const advance = () => {
    next.setUTCDate(next.getUTCDate() + (task.recurrence === "weekly" ? 7 : 1));
    if (task.recurrence === "weekdays") {
      while (next.getUTCDay() === 0 || next.getUTCDay() === 6) {
        next.setUTCDate(next.getUTCDate() + 1);
      }
    }
  };

  advance();
  while (next.toISOString().slice(0, 10) < today) advance();

  return next.toISOString().slice(0, 10);
};

const ensureNextOccurrence = async (task, user) => {
  const filter = { user, recurrenceParentId: task._id };
  const existing = await Task.findOne(filter);
  if (existing) return existing;

  try {
    return await Task.create({
      user,
      title: task.title,
      priority: task.priority,
      dueDate: nextDueDate(task),
      isFocusTask: task.isFocusTask,
      recurrence: task.recurrence,
      recurrenceParentId: task._id,
    });
  } catch (err) {
    if (err.code === 11000) return Task.findOne(filter);
    throw err;
  }
};

export const getTasks = async (req, res) => {
  try {
    const { filter = "today" } = req.query;
    const today = isValidDate(req.query.today)
      ? req.query.today
      : new Date().toISOString().slice(0, 10);

    const query = { user: req.user, deletedAt: null };

    if (filter === "completed") {
      query.isCompleted = true;
    } else if (filter === "today") {
      query.$or = [
        { isCompleted: false, dueDate: { $lte: today } },
        { isCompleted: true, dueDate: today },
      ];
    } else if (filter === "upcoming") {
      query.isCompleted = false;
      query.$or = [{ dueDate: { $gt: today } }, { dueDate: null }];
    }

    const tasks = await Task.find(query).lean();

    if (filter === "completed") {
      tasks.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    } else {
      tasks.sort(
        (a, b) =>
          Number(a.isCompleted) - Number(b.isCompleted) ||
          PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
          (a.dueDate || "9999").localeCompare(b.dueDate || "9999")
      );
    }

    res.json({ tasks });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};

export const createTask = async (req, res) => {
  try {
    const { title, priority, dueDate, isFocusTask = false, recurrence = "none" } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ message: "Title is required" });
    }
    if (typeof isFocusTask !== "boolean") {
      return res.status(400).json({ message: "Invalid focus timer setting" });
    }

    const task = await Task.create({
      user: req.user,
      title,
      priority,
      dueDate: dueDate || null,
      isFocusTask,
      recurrence,
    });

    res.status(201).json({ task });
  } catch (err) {
    if (err.name === "ValidationError") {
      return res.status(400).json({ message: err.message });
    }
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};

export const updateTask = async (req, res) => {
  try {
    const updates = {};
    for (const key of ["title", "priority", "dueDate", "isCompleted", "isFocusTask", "recurrence"]) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }
    if (updates.isFocusTask !== undefined && typeof updates.isFocusTask !== "boolean") {
      return res.status(400).json({ message: "Invalid focus timer setting" });
    }
    if (updates.dueDate === "") updates.dueDate = null;

    const task = await Task.findOneAndUpdate(
      { _id: req.params.id, user: req.user, deletedAt: null },
      updates,
      { new: true, runValidators: true }
    );

    if (!task) return res.status(404).json({ message: "Task not found" });
    const nextTask =
      req.body.isCompleted === true && task.recurrence !== "none"
        ? await ensureNextOccurrence(task, req.user)
        : null;
    res.json({ task, nextTask });
  } catch (err) {
    if (err.name === "ValidationError" || err.name === "CastError") {
      return res.status(400).json({ message: "Invalid data" });
    }
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};

// DELETE /api/tasks/:id
export const deleteTask = async (req, res) => {
  try {
    const task = await Task.findOneAndUpdate(
      { _id: req.params.id, user: req.user, deletedAt: null },
      { deletedAt: new Date() },
      { new: true }
    );
    if (!task) return res.status(404).json({ message: "Task not found" });
    res.json({ message: "Task deleted" });
  } catch (err) {
    if (err.name === "CastError") {
      return res.status(400).json({ message: "Invalid id" });
    }
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};

// PUT /api/tasks/:id/restore
export const restoreTask = async (req, res) => {
  try {
    const task = await Task.findOneAndUpdate(
      { _id: req.params.id, user: req.user, deletedAt: { $ne: null } },
      { deletedAt: null },
      { new: true }
    );
    if (!task) return res.status(404).json({ message: "Task not found or no longer available" });
    res.json({ task });
  } catch (err) {
    if (err.name === "CastError") {
      return res.status(400).json({ message: "Invalid id" });
    }
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};
