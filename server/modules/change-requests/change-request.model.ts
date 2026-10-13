import mongoose from "mongoose";

const changeRequestSchema = new mongoose.Schema(
  {
    number: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    sourceRequestId: { type: mongoose.Schema.Types.ObjectId, ref: "WorkItem" },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    status: {
      type: String,
      enum: ["raised", "impact_assessed", "internally_approved", "approved", "rejected_internal", "rejected_client", "withdrawn"],
      default: "raised",
    },
    scopeImpact: { type: String },
    hoursImpact: { type: Number, default: 0 },
    estimatedCost: { type: mongoose.Schema.Types.Decimal128 },
    newEndDate: { type: Date },
    proposedTasks: [{ _id: false, title: String, estimateHours: Number }],
    assessedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    internalApprovedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    internalApprovedAt: { type: Date },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    approvedAt: { type: Date },
    rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    rejectionReason: { type: String },
    appliedAt: { type: Date },
  },
  { timestamps: true }
);

changeRequestSchema.index({ projectId: 1, number: 1 }, { unique: true });
changeRequestSchema.index({ orgId: 1, status: 1 });

export const ChangeRequest = mongoose.model("ChangeRequest", changeRequestSchema);
