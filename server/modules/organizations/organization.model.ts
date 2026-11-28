import mongoose from "mongoose";

const customFieldSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    label: { type: String, required: true },
    type: { type: String, enum: ["text", "number", "date", "dropdown", "user", "checkbox"], required: true },
    options: [{ type: String }],
    projectType: { type: String, enum: ["product", "service", "both"], default: "both" },
    entity: { type: String, enum: ["project", "work_item"], default: "work_item" },
    required: { type: Boolean, default: false },
  },
  { _id: false }
);

const organizationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String },
    logoUrl: { type: String },
    brandColor: { type: String },
    logo: {
      data: { type: Buffer, select: false },
      contentType: { type: String },
      updatedAt: { type: Date },
    },
    timeZone: { type: String, default: "Asia/Kolkata" },
    currency: { type: String, default: "INR", uppercase: true },
    workingDays: { type: [Number], default: [1, 2, 3, 4, 5] },
    holidays: [{ _id: false, date: Date, name: String }],
    sessionIdleTimeoutMinutes: { type: Number, default: 30 },
    mfaRequiredRoles: { type: [String], default: ["SA", "OA", "SEC", "FN", "PG", "AM", "PM", "PD"] },
    budgetAlertThresholds: { type: [Number], default: [50, 80, 100] },
    crApprovalLimits: {
      AM: { type: Number, default: 500000 },
      PG: { type: Number, default: 1000000 },
      FN: { type: Number, default: 1000000 },
    },
    executiveCrThreshold: { type: Number, default: 1000000 },
    orgAdminCanManageRoles: { type: Boolean, default: false },
    orgAdminCanViewBudgets: { type: Boolean, default: false },
    requireSubtasksDoneForDone: { type: Boolean, default: true },
    requireAcceptanceCriteriaForDone: { type: Boolean, default: true },
    customFields: [customFieldSchema],
    chatNotifications: {
      slackWebhookUrl: { type: String },
      teamsWebhookUrl: { type: String },
      events: { type: [String], default: ["work_item_completed", "deliverable_accepted", "deliverable_rejected", "budget_threshold", "health_alert"] },
    },
    invoiceDetails: {
      address: { type: String },
      taxId: { type: String },
      bankDetails: { type: String },
      defaultTaxPercent: { type: Number, default: 18 },
      paymentTermsDays: { type: Number, default: 15 },
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

export const Organization = mongoose.model("Organization", organizationSchema);
