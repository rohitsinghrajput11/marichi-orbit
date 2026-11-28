import mongoose from "mongoose";

const approvalRuleSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    name: { type: String, required: true, trim: true },
    entity: { type: String, enum: ["expense", "invoice"], required: true },
    minAmount: { type: Number, required: true, min: 0 },
    currency: { type: String, uppercase: true },
    approvalsRequired: { type: Number, required: true, min: 1, max: 5 },
    approverRoles: [{ type: String }],
    active: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

approvalRuleSchema.index({ orgId: 1, entity: 1, minAmount: -1 });

export const ApprovalRule = mongoose.model("ApprovalRule", approvalRuleSchema);
