import mongoose from "mongoose";
import Session from "../models/Session.js";
import Task from "../models/Task.js";

const isValidDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || "");

// "2026-11-24" -> "2026-11-23" (UTC math on a plain date, so no timezone surprises)
const dayBefore = (dateStr) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
};

// consecutive days ending today (or yesterday, if today has no session yet)
const calcStreak = (dates, today) => {
  const set = new Set(dates);
  let day = set.has(today) ? today : dayBefore(today);
  let streak = 0;
  while (set.has(day)) {
    streak++;
    day = dayBefore(day);
  }
  return streak;
};

// POST /api/sessions
export const createSession = async (req, res) => {
  try {
    const { clientId, label = "", duration, date, completedAt, taskId } = req.body;

    if (!clientId || typeof clientId !== "string") {
      return res.status(400).json({ message: "clientId is required" });
    }
    if (!isValidDate(date)) {
      return res.status(400).json({ message: "Valid date is required" });
    }

    let linkedTaskId = null;
    if (taskId !== undefined && taskId !== null) {
      if (typeof taskId !== "string" || !mongoose.Types.ObjectId.isValid(taskId)) {
        return res.status(400).json({ code: "TASK_LINK_INVALID", message: "Invalid task link" });
      }
      const task = await Task.findOne({ _id: taskId, user: req.user }).select("_id").lean();
      if (!task) {
        return res.status(400).json({ code: "TASK_LINK_INVALID", message: "Task link not found" });
      }
      linkedTaskId = task._id;
    }

    const session = await Session.create({
      user: req.user,
      taskId: linkedTaskId,
      clientId,
      label,
      duration,
      date,
      completedAt: completedAt ? new Date(completedAt) : new Date(),
    });

    res.status(201).json({ session });
  } catch (err) {
    if (err.code === 11000) return res.json({ duplicate: true });
    if (err.name === "ValidationError") {
      return res.status(400).json({ message: "Invalid data" });
    }
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};

// PUT /api/sessions/:id/label
export const updateSessionLabel = async (req, res) => {
  try {
    const { label } = req.body;
    if (typeof label !== "string" || label.trim().length > 100) {
      return res.status(400).json({ message: "Invalid label" });
    }
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid session id" });
    }

    const session = await Session.findOneAndUpdate(
      { _id: req.params.id, user: req.user },
      { $set: { label: label.trim() } },
      { new: true, runValidators: true }
    )
      .select("_id label duration date completedAt")
      .lean();

    if (!session) return res.status(404).json({ message: "Session not found" });
    res.json({ session });
  } catch (err) {
    if (err.name === "ValidationError") {
      return res.status(400).json({ message: "Invalid label" });
    }
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};

// PUT /api/sessions/group-label
export const updateSessionGroupLabel = async (req, res) => {
  try {
    const { date, from, to } = req.body;
    if (
      !isValidDate(date) ||
      typeof from !== "string" ||
      typeof to !== "string" ||
      from.trim().length > 100 ||
      to.trim().length > 100
    ) {
      return res.status(400).json({ message: "Invalid session label" });
    }

    const oldLabel = from.trim().toLowerCase();
    const newLabel = to.trim().toLowerCase();
    const result = await Session.updateMany(
      { user: req.user, date, label: oldLabel },
      { $set: { label: newLabel } }
    );

    res.json({ updated: result.modifiedCount, label: newLabel });
  } catch (err) {
    if (err.name === "ValidationError") {
      return res.status(400).json({ message: "Invalid session label" });
    }
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};

// GET /api/sessions/stats?today=&weekStart=&weekEnd=
export const getStats = async (req, res) => {
  try {
    const { today, weekStart, weekEnd } = req.query;
    if (![today, weekStart, weekEnd].every(isValidDate)) {
      return res.status(400).json({ message: "today, weekStart and weekEnd are required" });
    }

    const user = new mongoose.Types.ObjectId(req.user);

    const [todayAgg, byLabel, dates, sessions, byTask] = await Promise.all([
      Session.aggregate([
        { $match: { user, date: today } },
        { $group: { _id: null, minutes: { $sum: "$duration" }, count: { $sum: 1 } } },
      ]),
      Session.aggregate([
        { $match: { user, date: { $gte: weekStart, $lte: weekEnd } } },
        { $group: { _id: "$label", minutes: { $sum: "$duration" }, count: { $sum: 1 } } },
        { $sort: { minutes: -1 } },
      ]),
      Session.distinct("date", { user, date: { $lte: today } }),
      Session.find({ user, date: { $gte: weekStart, $lte: weekEnd } })
        .sort({ completedAt: -1, _id: -1 })
        .limit(50)
        .select("taskId label duration date completedAt")
        .lean(),
      Session.aggregate([
        { $match: { user, taskId: { $ne: null } } },
        { $group: { _id: "$taskId", minutes: { $sum: "$duration" } } },
      ]),
    ]);

    res.json({
      today: todayAgg[0]?.minutes || 0,
      todayCount: todayAgg[0]?.count || 0,
      week: byLabel.reduce((sum, l) => sum + l.minutes, 0),
      weekCount: byLabel.reduce((sum, l) => sum + l.count, 0),
      byLabel: byLabel.map((l) => ({ label: l._id, minutes: l.minutes })),
      streak: calcStreak(dates, today),
      sessions,
      byTask: byTask.map((item) => ({ taskId: item._id, minutes: item.minutes })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};

// PUT /api/sessions/relabel
export const relabelSessions = async (req, res) => {
  try {
    const { from = "", to = "", weekStart, weekEnd } = req.body;

    if (![weekStart, weekEnd].every(isValidDate)) {
      return res.status(400).json({ message: "weekStart and weekEnd are required" });
    }
    if (typeof from !== "string" || typeof to !== "string") {
      return res.status(400).json({ message: "Invalid label" });
    }

    const newLabel = to.trim().toLowerCase();
    if (newLabel.length > 100) {
      return res.status(400).json({ message: "Label is too long" });
    }

    const result = await Session.updateMany(
      {
        user: req.user,
        label: from.trim().toLowerCase(),
        date: { $gte: weekStart, $lte: weekEnd },
      },
      { $set: { label: newLabel } }
    );

    res.json({ updated: result.modifiedCount });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};