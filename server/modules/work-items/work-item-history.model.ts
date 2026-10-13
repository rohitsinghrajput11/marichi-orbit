import mongoose from "mongoose";

const workItemHistorySchema = new mongoose.Schema(
  {
    workItemId: { type: mongoose.Schema.Types.ObjectId, ref: "WorkItem", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    action: { type: String, default: "updated" },
    changes: [
      {
        _id: false,
        field: { type: String, required: true },
        oldValue: { type: mongoose.Schema.Types.Mixed },
        newValue: { type: mongoose.Schema.Types.Mixed },
      },
    ],
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

workItemHistorySchema.index({ workItemId: 1, createdAt: 1 });
workItemHistorySchema.index({ projectId: 1, createdAt: 1 });

export const WorkItemHistory = mongoose.model("WorkItemHistory", workItemHistorySchema);
