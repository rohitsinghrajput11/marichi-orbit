import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    title: { type: String, required: true },
    message: { type: String },
    type: {
      type: String,
      enum: [
        "task_assigned",
        "task_unassigned",
        "mentioned",
        "status_changed",
        "work_item_completed",
        "work_item_blocked",
        "comment_added",
        "overdue",
        "timesheet_submitted",
        "timesheet_approved",
        "timesheet_rejected",
        "budget_threshold",
        "deliverable_submitted",
        "deliverable_accepted",
        "deliverable_rejected",
        "cr_update",
        "billing_milestone_ready",
        "health_alert",
        "leave_requested",
        "general",
      ],
      default: "general",
    },
    entityType: { type: String },
    entityId: { type: mongoose.Schema.Types.ObjectId },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project" },
    emailStatus: { type: String, enum: ["not_sent", "logged", "sent", "failed"], default: "not_sent" },
    isRead: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, createdAt: -1 });

export const Notification = mongoose.model("Notification", notificationSchema);
