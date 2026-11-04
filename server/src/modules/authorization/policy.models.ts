import mongoose, { Schema, type Types } from "mongoose";
import { SCOPE_TYPES, type ScopeType } from "../../shared/enums.js";

/* ------------------------------------------------------------------ */
/* Field policies (B9.1, B14 `field_policies`)                          */
/* ------------------------------------------------------------------ */

export const FIELD_CLASSES = ["public", "internal", "confidential", "restricted"] as const;
export type FieldClass = (typeof FIELD_CLASSES)[number];

/**
 * Clearance tags a subject can hold on a project. A field is returned only when the subject holds
 * `requiredTag`. Tags are derived from permissions in field-security.ts.
 */
export const CLEARANCE_TAGS = [
  "internal",
  "budget_hours",
  "budget_money",
  "contract_value",
  "cr_value",
  "bill_rate",
  "cost_rate",
  "rate_aggregate",
  "margin",
  "personal_data",
] as const;
export type ClearanceTag = (typeof CLEARANCE_TAGS)[number];

export interface IFieldPolicy {
  orgId: Types.ObjectId | null;
  entity: string;
  field: string;
  class: FieldClass;
  requiredTag: ClearanceTag;
  description?: string;
}

const fieldPolicySchema = new Schema<IFieldPolicy>(
  {
    orgId: { type: Schema.Types.ObjectId, ref: "Organization", default: null },
    entity: { type: String, required: true },
    field: { type: String, required: true },
    class: { type: String, enum: FIELD_CLASSES, required: true },
    requiredTag: { type: String, enum: CLEARANCE_TAGS, required: true },
    description: { type: String },
  },
  { timestamps: true },
);
fieldPolicySchema.index({ orgId: 1, entity: 1, field: 1 }, { unique: true });

export const FieldPolicy = mongoose.model<IFieldPolicy>("FieldPolicy", fieldPolicySchema);

/* ------------------------------------------------------------------ */
/* Separation of duties: toxic combinations (B10.1, B14 `sod_rules`)    */
/* ------------------------------------------------------------------ */

export interface ISodRule {
  orgId: Types.ObjectId | null;
  code: string;
  kind: "block" | "flag";
  /** Base role codes. "*internal" matches any internal role. */
  roleA: string;
  roleB: string;
  /** Where the two bindings must coincide for the rule to trigger. */
  overlap: "same_service_project" | "same_org" | "same_client_account";
  /** For flags: how long the combination may exist before it is flagged (days). */
  graceDays?: number | null;
  description: string;
  active: boolean;
}

const sodRuleSchema = new Schema<ISodRule>(
  {
    orgId: { type: Schema.Types.ObjectId, ref: "Organization", default: null },
    code: { type: String, required: true },
    kind: { type: String, enum: ["block", "flag"], required: true },
    roleA: { type: String, required: true },
    roleB: { type: String, required: true },
    overlap: { type: String, enum: ["same_service_project", "same_org", "same_client_account"], required: true },
    graceDays: { type: Number, default: null },
    description: { type: String, required: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
sodRuleSchema.index({ orgId: 1, code: 1 }, { unique: true });

export const SeparationOfDutiesRule = mongoose.model<ISodRule>("SeparationOfDutiesRule", sodRuleSchema);

/* ------------------------------------------------------------------ */
/* Groups (B13.1)                                                       */
/* ------------------------------------------------------------------ */

export interface IGroup {
  _id: Types.ObjectId;
  orgId: Types.ObjectId;
  name: string;
  description?: string;
  source: "local" | "idp";
  memberIds: Types.ObjectId[];
  createdBy?: Types.ObjectId | null;
}

const groupSchema = new Schema<IGroup>(
  {
    orgId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, maxlength: 1000 },
    source: { type: String, enum: ["local", "idp"], default: "local" },
    memberIds: [{ type: Schema.Types.ObjectId, ref: "User" }],
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);
groupSchema.index({ orgId: 1, name: 1 }, { unique: true });
groupSchema.index({ orgId: 1, memberIds: 1 });

export const Group = mongoose.model<IGroup>("Group", groupSchema);

/* ------------------------------------------------------------------ */
/* Just-in-time elevation (B13.3, B14 `access_requests`)                */
/* ------------------------------------------------------------------ */

export interface IAccessRequest {
  _id: Types.ObjectId;
  orgId: Types.ObjectId;
  userId: Types.ObjectId;
  roleId: Types.ObjectId;
  roleCode: string;
  scopeType: ScopeType;
  scopeId: Types.ObjectId;
  reason: string;
  durationHours: number;
  status: "pending" | "approved" | "rejected" | "cancelled";
  approverId?: Types.ObjectId | null;
  decidedAt?: Date | null;
  decisionReason?: string | null;
  bindingId?: Types.ObjectId | null;
  expiresAt?: Date | null;
  createdAt: Date;
}

const accessRequestSchema = new Schema<IAccessRequest>(
  {
    orgId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    roleId: { type: Schema.Types.ObjectId, ref: "Role", required: true },
    roleCode: { type: String, required: true },
    scopeType: { type: String, enum: SCOPE_TYPES, required: true },
    scopeId: { type: Schema.Types.ObjectId, required: true },
    reason: { type: String, required: true, maxlength: 1000 },
    durationHours: { type: Number, required: true, min: 1, max: 336 },
    status: { type: String, enum: ["pending", "approved", "rejected", "cancelled"], default: "pending" },
    approverId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    decidedAt: { type: Date, default: null },
    decisionReason: { type: String, maxlength: 1000, default: null },
    bindingId: { type: Schema.Types.ObjectId, ref: "RoleBinding", default: null },
    expiresAt: { type: Date, default: null },
  },
  { timestamps: true },
);
accessRequestSchema.index({ orgId: 1, status: 1, createdAt: -1 });
accessRequestSchema.index({ orgId: 1, userId: 1, createdAt: -1 });

export const AccessRequest = mongoose.model<IAccessRequest>("AccessRequest", accessRequestSchema);

/* ------------------------------------------------------------------ */
/* Access reviews / certification campaigns (B13.4)                     */
/* ------------------------------------------------------------------ */

export interface IAccessReviewItem {
  bindingId: Types.ObjectId;
  subjectId: Types.ObjectId;
  roleCode: string;
  decision: "pending" | "certified" | "revoked";
  decidedBy?: Types.ObjectId | null;
  decidedAt?: Date | null;
  note?: string | null;
}

export interface IAccessReview {
  _id: Types.ObjectId;
  orgId: Types.ObjectId;
  name: string;
  scopeType: ScopeType;
  scopeId: Types.ObjectId;
  reviewerId: Types.ObjectId;
  dueAt: Date;
  status: "open" | "completed" | "enforced";
  items: IAccessReviewItem[];
  createdBy: Types.ObjectId;
  completedAt?: Date | null;
  enforcedAt?: Date | null;
}

const accessReviewSchema = new Schema<IAccessReview>(
  {
    orgId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    name: { type: String, required: true, maxlength: 200 },
    scopeType: { type: String, enum: SCOPE_TYPES, required: true },
    scopeId: { type: Schema.Types.ObjectId, required: true },
    reviewerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    dueAt: { type: Date, required: true },
    status: { type: String, enum: ["open", "completed", "enforced"], default: "open" },
    items: [
      new Schema<IAccessReviewItem>(
        {
          bindingId: { type: Schema.Types.ObjectId, ref: "RoleBinding", required: true },
          subjectId: { type: Schema.Types.ObjectId, required: true },
          roleCode: { type: String, required: true },
          decision: { type: String, enum: ["pending", "certified", "revoked"], default: "pending" },
          decidedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
          decidedAt: { type: Date, default: null },
          note: { type: String, maxlength: 500, default: null },
        },
        { _id: false },
      ),
    ],
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    completedAt: { type: Date, default: null },
    enforcedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
accessReviewSchema.index({ orgId: 1, status: 1, dueAt: 1 });

export const AccessReview = mongoose.model<IAccessReview>("AccessReview", accessReviewSchema);
