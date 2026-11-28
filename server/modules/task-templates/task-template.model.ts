import mongoose from "mongoose";

const itemSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    type: { type: String, default: "task" },
    description: { type: String },
    priority: { type: String, enum: ["critical", "high", "medium", "low"], default: "medium" },
    estimateHours: { type: Number },
    offsetDays: { type: Number, default: 0 },
    checklist: [{ type: String }],
    subtasks: [{ type: String }],
    visibility: { type: String, enum: ["internal", "shared"], default: "internal" },
  },
  { _id: false }
);

const taskTemplateSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    name: { type: String, required: true, trim: true },
    description: { type: String },
    projectType: { type: String, enum: ["product", "service", "both"], default: "both" },
    items: [itemSchema],
    usageCount: { type: Number, default: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

taskTemplateSchema.index({ orgId: 1, name: 1 }, { unique: true });

export const TaskTemplate = mongoose.model("TaskTemplate", taskTemplateSchema);
