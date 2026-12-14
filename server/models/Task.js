import mongoose from "mongoose";

const taskSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    priority: {
      type: String,
      enum: ["low", "medium", "high"],
      default: "medium",
    },
    dueDate: {
      type: String,
      default: null,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    isFocusTask: { type: Boolean, default: false },
    recurrence: { type: String, enum: ["none", "daily", "weekdays", "weekly"], default: "none" },
    recurrenceParentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Task",
      select: false,
    },
    isCompleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Clean up soft-deleted task records created by earlier app versions.
taskSchema.index({ deletedAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });
taskSchema.index({ recurrenceParentId: 1 }, { unique: true, sparse: true });

export default mongoose.model("Task", taskSchema);