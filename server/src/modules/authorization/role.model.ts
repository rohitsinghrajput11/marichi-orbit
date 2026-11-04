import mongoose, { Schema, type Types } from "mongoose";
import { PROJECT_TYPES, type ProjectType } from "../../shared/enums.js";
import type { ConditionRef, RoleTier } from "./system-roles.js";

export interface IGrant {
  permission: string;
  conditions: ConditionRef[];
}

export const ROLE_STATUSES = ["draft", "pending_approval", "active", "retired"] as const;
export type RoleStatus = (typeof ROLE_STATUSES)[number];

export interface IRole {
  _id: Types.ObjectId;
  /** null for system roles, which are shared across tenants (B14). */
  orgId: Types.ObjectId | null;
  code: string;
  name: string;
  description?: string;
  tier: RoleTier;
  isExternal: boolean;
  projectTypes: ProjectType[];
  isSystem: boolean;
  status: RoleStatus;
  version: number;
  grants: IGrant[];
  /** For custom roles: the system role this was cloned from. Drives "Assigned by" and MFA policy. */
  baseRoleCode: string;
  assignableBy: string[];
  restrictedBypass: boolean;
  requiresExpiry: boolean;
  defaultExpiryDays?: number | null;
  maxExpiryDays?: number | null;
  twoPersonGrant: boolean;
  ownerId?: Types.ObjectId | null;
  reviewAt?: Date | null;
  createdBy?: Types.ObjectId | null;
  approvedBy?: Types.ObjectId | null;
  approvedAt?: Date | null;
  /** B12.2: a change that adds Confidential/Restricted permissions waits here for approval. */
  pendingChange?: {
    grants: IGrant[];
    name?: string | null;
    description?: string | null;
    requestedBy: Types.ObjectId;
    requestedAt: Date;
  } | null;
  createdAt: Date;
  updatedAt: Date;
}

const conditionSchema = new Schema<ConditionRef>({ code: { type: String, required: true }, params: { type: Schema.Types.Mixed } }, { _id: false });
const grantSchema = new Schema<IGrant>({ permission: { type: String, required: true }, conditions: { type: [conditionSchema], default: [] } }, { _id: false });

const roleSchema = new Schema<IRole>(
  {
    orgId: { type: Schema.Types.ObjectId, ref: "Organization", default: null },
    code: { type: String, required: true, trim: true, maxlength: 40 },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, maxlength: 1000 },
    tier: { type: String, enum: ["T1", "T2", "T3", "T4"], required: true },
    isExternal: { type: Boolean, default: false },
    projectTypes: [{ type: String, enum: PROJECT_TYPES }],
    isSystem: { type: Boolean, default: false },
    status: { type: String, enum: ROLE_STATUSES, default: "draft" },
    version: { type: Number, default: 1 },
    grants: { type: [grantSchema], default: [] },
    baseRoleCode: { type: String, required: true },
    assignableBy: [{ type: String }],
    restrictedBypass: { type: Boolean, default: false },
    requiresExpiry: { type: Boolean, default: false },
    defaultExpiryDays: { type: Number, default: null },
    maxExpiryDays: { type: Number, default: null },
    twoPersonGrant: { type: Boolean, default: false },
    ownerId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    approvedAt: { type: Date, default: null },
    pendingChange: {
      type: new Schema(
        {
          grants: { type: [grantSchema], default: [] },
          name: { type: String, default: null },
          description: { type: String, default: null },
          requestedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
          requestedAt: { type: Date, required: true },
        },
        { _id: false },
      ),
      default: null,
    },
  },
  { timestamps: true },
);

roleSchema.index({ orgId: 1, code: 1 }, { unique: true });
roleSchema.index({ orgId: 1, status: 1 });

export const Role = mongoose.model<IRole>("Role", roleSchema);

/** B12.2: previous versions are kept for audit and rollback. */
export interface IRoleVersion {
  roleId: Types.ObjectId;
  orgId: Types.ObjectId | null;
  version: number;
  name: string;
  grants: IGrant[];
  changedBy?: Types.ObjectId | null;
  approvedBy?: Types.ObjectId | null;
  createdAt: Date;
}

const roleVersionSchema = new Schema<IRoleVersion>(
  {
    roleId: { type: Schema.Types.ObjectId, ref: "Role", required: true },
    orgId: { type: Schema.Types.ObjectId, ref: "Organization", default: null },
    version: { type: Number, required: true },
    name: { type: String, required: true },
    grants: { type: [grantSchema], default: [] },
    changedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
roleVersionSchema.index({ roleId: 1, version: 1 }, { unique: true });

export const RoleVersion = mongoose.model<IRoleVersion>("RoleVersion", roleVersionSchema);
