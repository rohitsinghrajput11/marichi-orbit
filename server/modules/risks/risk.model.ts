import mongoose from "mongoose";

const riskSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    severity: { type: String, enum: ["low", "medium", "high", "critical"], default: "medium" },
    probability: { type: String, enum: ["low", "medium", "high"], default: "medium" },
    status: { type: String, enum: ["open", "mitigated", "closed"], default: "open" },
    mitigation: { type: String },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    dueDate: { type: Date },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

riskSchema.index({ projectId: 1, status: 1 });

export const Risk = mongoose.model("Risk", riskSchema);
