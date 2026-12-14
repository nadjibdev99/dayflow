import mongoose from "mongoose";

const noteSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    taskId: { type: mongoose.Schema.Types.ObjectId, ref: "Task", default: null },
    title: { type: String, default: "", trim: true, maxlength: 200 },
    content: { type: String, default: "", maxlength: 100000 },
    subject: { type: String, default: "", trim: true, lowercase: true, maxlength: 50 },
    isPinned: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

noteSchema.index({ user: 1, updatedAt: -1 });
noteSchema.index({ deletedAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });

export default mongoose.model("Note", noteSchema);