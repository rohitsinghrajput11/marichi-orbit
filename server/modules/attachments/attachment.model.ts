import mongoose from "mongoose";

const attachmentSchema = new mongoose.Schema(
  {
    fileName: { type: String, required: true },
    storageKey: { type: String, required: true, select: false },
    fileType: { type: String },
    size: { type: Number, required: true },
    version: { type: Number, default: 1 },
    previousVersionId: { type: mongoose.Schema.Types.ObjectId, ref: "Attachment" },
    versionGroupId: { type: mongoose.Schema.Types.ObjectId },
    isLatest: { type: Boolean, default: true },
    visibility: { type: String, enum: ["internal", "shared"], default: "internal" },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    workItemId: { type: mongoose.Schema.Types.ObjectId, ref: "WorkItem" },
    deletedAt: { type: Date },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

attachmentSchema.index({ projectId: 1, workItemId: 1 });
attachmentSchema.index({ versionGroupId: 1, version: -1 });
attachmentSchema.index({ fileName: "text" });

export const Attachment = mongoose.model("Attachment", attachmentSchema);
