import mongoose from "mongoose";

const releaseSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    version: { type: String, required: true, trim: true },
    description: { type: String },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    releaseDate: { type: Date },
    status: { type: String, enum: ["planned", "in_progress", "approved", "released", "cancelled"], default: "planned" },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    approvedAt: { type: Date },
    releasedAt: { type: Date },
  },
  { timestamps: true }
);

releaseSchema.index({ projectId: 1, version: 1 }, { unique: true });

export const Release = mongoose.model("Release", releaseSchema);
