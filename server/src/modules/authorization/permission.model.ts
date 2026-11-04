import mongoose, { Schema } from "mongoose";
import { PROJECT_TYPES, SCOPE_TYPES, type ProjectType, type ScopeType } from "../../shared/enums.js";
import type { PermissionClass } from "./catalogue.js";

/** Persisted copy of the code catalogue (B14 `permissions`), kept in sync by the seed script. */
export interface IPermission {
  code: string;
  resource: string;
  action: string;
  description: string;
  class: PermissionClass;
  allowedScopes: ScopeType[];
  projectTypes: ProjectType[];
  isWrite: boolean;
  isApproval: boolean;
  requiresMfa: boolean;
  bitIndex: number;
  deprecated: boolean;
}

const permissionSchema = new Schema<IPermission>(
  {
    code: { type: String, required: true, unique: true, trim: true },
    resource: { type: String, required: true },
    action: { type: String, required: true },
    description: { type: String, required: true },
    class: { type: String, enum: ["public", "internal", "confidential", "restricted"], required: true },
    allowedScopes: [{ type: String, enum: SCOPE_TYPES }],
    projectTypes: [{ type: String, enum: PROJECT_TYPES }],
    isWrite: { type: Boolean, default: false },
    isApproval: { type: Boolean, default: false },
    requiresMfa: { type: Boolean, default: false },
    bitIndex: { type: Number, required: true, unique: true },
    deprecated: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const Permission = mongoose.model<IPermission>("Permission", permissionSchema);
