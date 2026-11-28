import mongoose from "mongoose";

const expenseSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    date: { type: Date, required: true },
    category: { type: String, enum: ["travel", "software", "hardware", "subcontractor", "meals", "other"], default: "other" },
    description: { type: String, required: true, trim: true },
    amount: { type: mongoose.Schema.Types.Decimal128, required: true },
    currency: { type: String, default: "INR" },
    billable: { type: Boolean, default: false },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    receiptAttachmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Attachment" },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: "Invoice" },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    approvals: [{ _id: false, userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, at: { type: Date } }],
    approvalsRequired: { type: Number, default: 1 },
    approverRoles: [{ type: String }],
    approvalRule: { type: String },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    decidedAt: { type: Date },
    reason: { type: String },
  },
  { timestamps: true }
);

expenseSchema.index({ projectId: 1, date: -1 });
expenseSchema.index({ orgId: 1, status: 1 });

export const Expense = mongoose.model("Expense", expenseSchema);
