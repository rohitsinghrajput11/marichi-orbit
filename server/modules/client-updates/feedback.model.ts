import mongoose from "mongoose";

const feedbackSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    milestoneId: { type: mongoose.Schema.Types.ObjectId, ref: "Milestone" },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: "Client" },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    rating: { type: Number, min: 1, max: 5, required: true },
    comment: { type: String },
  },
  { timestamps: true }
);

feedbackSchema.index({ projectId: 1, createdAt: -1 });
feedbackSchema.index({ orgId: 1, clientId: 1 });
feedbackSchema.index({ userId: 1, projectId: 1, milestoneId: 1 });

export const Feedback = mongoose.model("Feedback", feedbackSchema);
