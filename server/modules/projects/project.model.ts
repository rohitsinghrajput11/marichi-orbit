import mongoose from "mongoose";

const projectSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    description: { type: String },
    type: { type: String, enum: ["product", "service"], required: true },
    status: {
      type: String,
      enum: ["draft", "planned", "active", "on_hold", "completed", "cancelled", "archived"],
      default: "draft",
    },
    priority: { type: String, enum: ["critical", "high", "medium", "low"], default: "medium" },
    health: {
      status: { type: String, enum: ["on_track", "at_risk", "off_track"], default: "on_track" },
      reason: { type: String },
      updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      updatedAt: { type: Date },
      auto: { type: Boolean, default: false },
    },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: "Workspace", required: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: "Client" },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    projectManagerId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    startDate: { type: Date },
    dueDate: { type: Date },
    restricted: { type: Boolean, default: false },
    clientReports: { type: Boolean, default: true },
    clientReportSentAt: { type: Date },
    customFields: { type: Map, of: mongoose.Schema.Types.Mixed, default: {} },
    wipLimits: { type: Map, of: Number, default: {} },
    templateId: { type: mongoose.Schema.Types.ObjectId, ref: "ProjectTemplate" },
    taskSequence: { type: Number, default: 0 },
    typeLockedAt: { type: Date },
    statusBeforeArchive: { type: String },
    completedAt: { type: Date },
    productDetails: {
      productLine: { type: String },
      releaseVersion: { type: String },
      targetQuarter: { type: String },
      releaseCadence: { type: String },
      roadmap: [
        {
          title: { type: String, required: true },
          description: { type: String },
          quarter: { type: String },
          status: { type: String, enum: ["planned", "in_progress", "done"], default: "planned" },
        },
      ],
    },
    serviceDetails: {
      sowId: { type: String },
      contractValue: { type: mongoose.Schema.Types.Decimal128 },
      currency: { type: String, uppercase: true, default: "INR" },
      billingModel: { type: String, enum: ["fixed_price", "time_and_material", "retainer", "milestone_based"] },
      budgetHours: { type: Number, default: 0 },
      budgetAmount: { type: mongoose.Schema.Types.Decimal128 },
      rateCardId: { type: mongoose.Schema.Types.ObjectId, ref: "RateCard" },
      alertsSent: { type: [Number], default: [] },
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

projectSchema.index({ orgId: 1, code: 1 }, { unique: true });
projectSchema.index({ orgId: 1, workspaceId: 1 });
projectSchema.index({ orgId: 1, clientId: 1 });
projectSchema.index({ orgId: 1, status: 1, updatedAt: -1 });
projectSchema.index({ name: "text", description: "text" });

export const Project = mongoose.model("Project", projectSchema);
