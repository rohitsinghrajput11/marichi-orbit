import mongoose from "mongoose";

const issueSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    severity: { type: String, enum: ["low", "medium", "high", "critical"], default: "medium" },
    status: { type: String, enum: ["open", "in_progress", "resolved", "closed"], default: "open" },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    assigneeId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    resolution: { type: String },
    dueDate: { type: Date },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

issueSchema.index({ projectId: 1, status: 1 });

export const Issue = mongoose.model("Issue", issueSchema);
