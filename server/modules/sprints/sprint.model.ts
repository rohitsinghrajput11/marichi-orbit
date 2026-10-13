import mongoose from "mongoose";

const sprintSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    goal: { type: String },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    status: { type: String, enum: ["planned", "active", "completed"], default: "planned" },
    committedPoints: { type: Number, default: 0 },
    completedPoints: { type: Number, default: 0 },
    closedAt: { type: Date },
  },
  { timestamps: true }
);

sprintSchema.index({ projectId: 1, status: 1 });

export const Sprint = mongoose.model("Sprint", sprintSchema);
