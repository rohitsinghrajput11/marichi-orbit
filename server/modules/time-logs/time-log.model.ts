import mongoose from "mongoose";

const timeLogSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    workItemId: { type: mongoose.Schema.Types.ObjectId, ref: "WorkItem", required: true },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: "Invoice" },
    timesheetId: { type: mongoose.Schema.Types.ObjectId, ref: "Timesheet" },
    hours: { type: Number, required: true, min: 0.25, max: 24 },
    billable: { type: Boolean, default: false },
    description: { type: String },
    date: { type: Date, required: true },
    status: { type: String, enum: ["draft", "submitted", "approved", "rejected"], default: "draft" },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    approvedAt: { type: Date },
    rejectionReason: { type: String },
  },
  { timestamps: true }
);

timeLogSchema.index({ userId: 1, date: 1 });
timeLogSchema.index({ projectId: 1, status: 1, date: 1 });
timeLogSchema.index({ timesheetId: 1 });
timeLogSchema.index({ workItemId: 1, status: 1 });
timeLogSchema.index({ projectId: 1, date: -1 });
timeLogSchema.index({ orgId: 1, date: -1 });

export const TimeLog = mongoose.model("TimeLog", timeLogSchema);
