import mongoose from "mongoose";

const projectTemplateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    projectType: { type: String, enum: ["product", "service"], required: true },
    milestones: [{ _id: false, key: String, name: String, kind: String, offsetDays: Number }],
    workItems: [
      {
        _id: false,
        key: String,
        parentKey: String,
        milestoneKey: String,
        type: { type: String },
        title: String,
        description: String,
        estimateHours: Number,
        storyPoints: Number,
        acceptanceCriteria: [String],
        checklist: [String],
        priority: String,
        labels: [String],
        visibility: String,
        customFields: mongoose.Schema.Types.Mixed,
      },
    ],
    wipLimits: { type: Map, of: Number, default: {} },
    customFields: [{ _id: false, key: String, value: mongoose.Schema.Types.Mixed }],
    status: { type: String, enum: ["active", "archived"], default: "active" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

projectTemplateSchema.index({ orgId: 1, name: 1 }, { unique: true });

export const ProjectTemplate = mongoose.model("ProjectTemplate", projectTemplateSchema);
