import mongoose from "mongoose";

const timesheetSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    weekStart: { type: Date, required: true },
    weekEnd: { type: Date, required: true },
    status: {
      type: String,
      enum: ["draft", "submitted", "partially_approved", "approved", "rejected"],
      default: "draft",
    },
    submittedAt: { type: Date },
    history: [
      {
        _id: false,
        action: { type: String, enum: ["submitted", "approved", "rejected", "unlocked"] },
        actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        reason: { type: String },
        timeLogIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "TimeLog" }],
        at: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

timesheetSchema.index({ userId: 1, weekStart: 1 }, { unique: true });
timesheetSchema.index({ orgId: 1, status: 1 });

export const Timesheet = mongoose.model("Timesheet", timesheetSchema);
