import mongoose from "mongoose";

const roleBindingSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    roleId: { type: mongoose.Schema.Types.ObjectId, ref: "Role", required: true },
    roleCode: { type: String, required: true },
    scopeType: {
      type: String,
      enum: ["organization", "workspace", "client", "project", "work_item"],
      required: true,
    },
    scopeId: { type: mongoose.Schema.Types.ObjectId, required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project" },
    status: { type: String, enum: ["active", "pending_approval", "revoked"], default: "active" },
    expiresAt: { type: Date },
    grantedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reason: { type: String },
    revokedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    revokedAt: { type: Date },
  },
  { timestamps: true }
);

roleBindingSchema.index(
  { userId: 1, roleId: 1, scopeType: 1, scopeId: 1 },
  { unique: true, partialFilterExpression: { status: "active" } }
);
roleBindingSchema.index({ orgId: 1, scopeType: 1, scopeId: 1 });

export const RoleBinding = mongoose.model("RoleBinding", roleBindingSchema);
