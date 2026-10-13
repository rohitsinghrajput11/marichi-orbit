import mongoose from "mongoose";

const deliverableReviewSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    deliverableId: { type: mongoose.Schema.Types.ObjectId, ref: "WorkItem", required: true },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    note: { type: String },
    attachmentIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Attachment" }],
    decision: { type: String, enum: ["pending", "accepted", "rejected"], default: "pending" },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    decidedAt: { type: Date },
    reason: { type: String },
  },
  { timestamps: true }
);

deliverableReviewSchema.index({ deliverableId: 1, createdAt: -1 });

export const DeliverableReview = mongoose.model("DeliverableReview", deliverableReviewSchema);
