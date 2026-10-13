import mongoose from "mongoose";

const workItemDependencySchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    workItemId: { type: mongoose.Schema.Types.ObjectId, ref: "WorkItem", required: true },
    dependsOnWorkItemId: { type: mongoose.Schema.Types.ObjectId, ref: "WorkItem", required: true },
    type: { type: String, enum: ["blocks", "relates_to", "duplicates"], default: "blocks" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

workItemDependencySchema.index({ workItemId: 1, dependsOnWorkItemId: 1, type: 1 }, { unique: true });
workItemDependencySchema.index({ dependsOnWorkItemId: 1 });

export const WorkItemDependency = mongoose.model("WorkItemDependency", workItemDependencySchema);
