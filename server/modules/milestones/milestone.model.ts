import mongoose from "mongoose";

const milestoneSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String },
    kind: { type: String, enum: ["phase", "milestone"], default: "milestone" },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    phaseId: { type: mongoose.Schema.Types.ObjectId, ref: "Milestone" },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    startDate: { type: Date },
    dueDate: { type: Date },
    status: { type: String, enum: ["pending", "in_progress", "completed", "cancelled"], default: "pending" },
    isBillingMilestone: { type: Boolean, default: false },
    billingAmount: { type: mongoose.Schema.Types.Decimal128 },
    billingStatus: { type: String, enum: ["not_ready", "ready_for_invoice", "invoiced"], default: "not_ready" },
    completedAt: { type: Date },
  },
  { timestamps: true }
);

milestoneSchema.index({ projectId: 1, dueDate: 1 });
milestoneSchema.index({ projectId: 1, kind: 1, status: 1, dueDate: 1 });

export const Milestone = mongoose.model("Milestone", milestoneSchema);
