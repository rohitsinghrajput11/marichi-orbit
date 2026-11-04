import mongoose from "mongoose";

const savedViewSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project" },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    filters: { type: mongoose.Schema.Types.Mixed, default: {} },
    sort: { type: String },
    groupBy: { type: String },
    shared: { type: Boolean, default: false },
  },
  { timestamps: true, minimize: false }
);

savedViewSchema.index({ orgId: 1, userId: 1 });
savedViewSchema.index({ projectId: 1, shared: 1 });

export const SavedView = mongoose.model("SavedView", savedViewSchema);
