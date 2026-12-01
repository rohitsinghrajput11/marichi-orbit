import mongoose from "mongoose";

const commentSchema = new mongoose.Schema(
  {
    content: { type: String, required: true, maxlength: 10000 },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    workItemId: { type: mongoose.Schema.Types.ObjectId, ref: "WorkItem", required: true },
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    visibility: { type: String, enum: ["internal", "shared"], default: "internal" },
    mentionIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    reactions: [{ _id: false, emoji: String, userIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }] }],
    editedAt: { type: Date },
    deletedAt: { type: Date },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

commentSchema.index({ workItemId: 1, createdAt: 1 });
commentSchema.index({ projectId: 1, deletedAt: -1 });
commentSchema.index({ content: "text" });

export const Comment = mongoose.model("Comment", commentSchema);
