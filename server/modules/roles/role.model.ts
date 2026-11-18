import mongoose from "mongoose";

const roleSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    description: { type: String },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", default: null },
    tier: { type: String, enum: ["T1", "T2", "T3", "T4"], required: true },
    isSystem: { type: Boolean, default: false },
    isExternal: { type: Boolean, default: false },
    projectTypes: { type: [String], default: ["product", "service"] },
    baseRoleCode: { type: String, required: true },
    assignableBy: [{ type: String }],
    permissions: [{ _id: false, code: { type: String, required: true }, conditions: [{ type: String }] }],
    status: { type: String, enum: ["pending_approval", "active", "retired"], default: "active" },
    version: { type: Number, default: 1 },
    reviewAt: { type: Date },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    pendingChangeBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

roleSchema.index({ orgId: 1, code: 1 }, { unique: true });

export const Role = mongoose.model("Role", roleSchema);
