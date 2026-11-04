import mongoose, { Schema, type Types } from "mongoose";
import { SCOPE_TYPES, type ScopeType } from "../../shared/enums.js";

export const BINDING_STATUSES = ["active", "pending_approval", "suspended", "revoked"] as const;
export type BindingStatus = (typeof BINDING_STATUSES)[number];

export const BINDING_SOURCES = ["manual", "invitation", "jit", "access_review", "bootstrap", "project_creation"] as const;

/** Subject + Role + Scope (+ expiry): the unit of access (B3, B14 `role_bindings`). */
export interface IRoleBinding {
  _id: Types.ObjectId;
  orgId: Types.ObjectId;
  subjectType: "user" | "group";
  subjectId: Types.ObjectId;
  roleId: Types.ObjectId;
  /** Denormalised for queries and audit readability. */
  roleCode: string;
  scopeType: ScopeType;
  scopeId: Types.ObjectId;
  /** For project / work_item scopes: the owning project (fast ancestor lookup, IN-5). */
  projectId?: Types.ObjectId | null;
  expiresAt?: Date | null;
  status: BindingStatus;
  /** True while the binding is not revoked; backs the partial unique index on (subject, role, scope). */
  isLive: boolean;
  source: (typeof BINDING_SOURCES)[number];
  reason?: string | null;
  grantedBy?: Types.ObjectId | null;
  approvedBy?: Types.ObjectId | null;
  approvedAt?: Date | null;
  revokedBy?: Types.ObjectId | null;
  revokedAt?: Date | null;
  revokeReason?: string | null;
  lastCertifiedAt?: Date | null;
  expiryWarningSentAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const roleBindingSchema = new Schema<IRoleBinding>(
  {
    orgId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    subjectType: { type: String, enum: ["user", "group"], default: "user" },
    subjectId: { type: Schema.Types.ObjectId, required: true },
    roleId: { type: Schema.Types.ObjectId, ref: "Role", required: true },
    roleCode: { type: String, required: true },
    scopeType: { type: String, enum: SCOPE_TYPES, required: true },
    scopeId: { type: Schema.Types.ObjectId, required: true },
    projectId: { type: Schema.Types.ObjectId, ref: "Project", default: null },
    expiresAt: { type: Date, default: null },
    status: { type: String, enum: BINDING_STATUSES, default: "active" },
    isLive: { type: Boolean, default: true },
    source: { type: String, enum: BINDING_SOURCES, default: "manual" },
    reason: { type: String, maxlength: 500, default: null },
    grantedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    approvedAt: { type: Date, default: null },
    revokedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    revokedAt: { type: Date, default: null },
    revokeReason: { type: String, maxlength: 500, default: null },
    lastCertifiedAt: { type: Date, default: null },
    expiryWarningSentAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// B14: unique on (subject, role, scope) among live bindings; org_id leads every index.
roleBindingSchema.index(
  { orgId: 1, subjectType: 1, subjectId: 1, roleId: 1, scopeType: 1, scopeId: 1 },
  { unique: true, partialFilterExpression: { isLive: true } },
);
roleBindingSchema.index({ orgId: 1, subjectId: 1, status: 1 });
roleBindingSchema.index({ orgId: 1, scopeType: 1, scopeId: 1, status: 1 });
roleBindingSchema.index({ orgId: 1, projectId: 1, status: 1 });
roleBindingSchema.index({ status: 1, expiresAt: 1 });

export const RoleBinding = mongoose.model<IRoleBinding>("RoleBinding", roleBindingSchema);
