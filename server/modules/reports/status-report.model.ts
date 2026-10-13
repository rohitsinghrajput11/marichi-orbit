import mongoose from "mongoose";

const statusReportSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    weekStart: { type: Date, required: true },
    summary: { type: String, default: "" },
    snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    visibility: { type: String, enum: ["internal", "shared"], default: "internal" },
    status: { type: String, enum: ["draft", "published"], default: "draft" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    publishedAt: { type: Date },
  },
  { timestamps: true }
);

statusReportSchema.index({ projectId: 1, weekStart: 1 }, { unique: true });

export const StatusReport = mongoose.model("StatusReport", statusReportSchema);
