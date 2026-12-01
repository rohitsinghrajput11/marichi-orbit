import mongoose from "mongoose";

const lineSchema = new mongoose.Schema(
  {
    description: { type: String, required: true },
    quantity: { type: Number, required: true, default: 1 },
    unit: { type: String, default: "item" },
    rate: { type: mongoose.Schema.Types.Decimal128, required: true },
    amount: { type: mongoose.Schema.Types.Decimal128, required: true },
    milestoneId: { type: mongoose.Schema.Types.ObjectId, ref: "Milestone" },
  },
  { _id: false }
);

const invoiceSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    number: { type: String, required: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: "Client", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    source: { type: String, enum: ["milestones", "hours"], required: true },
    periodFrom: { type: Date },
    periodTo: { type: Date },
    lines: [lineSchema],
    currency: { type: String, default: "INR" },
    subtotal: { type: mongoose.Schema.Types.Decimal128, required: true },
    taxPercent: { type: Number, default: 0 },
    taxAmount: { type: mongoose.Schema.Types.Decimal128, required: true },
    total: { type: mongoose.Schema.Types.Decimal128, required: true },
    status: { type: String, enum: ["draft", "sent", "paid", "void"], default: "draft" },
    issueDate: { type: Date, required: true },
    dueDate: { type: Date, required: true },
    notes: { type: String },
    approvals: [{ _id: false, userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, at: { type: Date } }],
    approvalsRequired: { type: Number, default: 0 },
    approverRoles: [{ type: String }],
    approvalRule: { type: String },
    sentAt: { type: Date },
    paidAt: { type: Date },
    voidedAt: { type: Date },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

invoiceSchema.index({ orgId: 1, number: 1 }, { unique: true });
invoiceSchema.index({ orgId: 1, projectId: 1, createdAt: -1 });
invoiceSchema.index({ orgId: 1, clientId: 1, status: 1, issueDate: -1 });
invoiceSchema.index({ orgId: 1, status: 1, dueDate: 1 });

export const Invoice = mongoose.model("Invoice", invoiceSchema);
