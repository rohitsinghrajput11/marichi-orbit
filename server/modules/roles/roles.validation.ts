import { z } from "zod";
import { objectId } from "../../middleware/validate.middleware.js";

const scopeType = z.enum(["organization", "workspace", "client", "project", "work_item"]);

export const createRoleSchema = z.object({
  sourceRoleId: objectId,
  code: z.string().regex(/^[A-Z][A-Z0-9_]{1,29}$/),
  name: z.string().min(2).max(100),
  description: z.string().max(1000).optional(),
  projectTypes: z.array(z.enum(["product", "service"])).min(1).optional(),
  addPermissions: z.array(z.string()).optional(),
  removePermissions: z.array(z.string()).optional(),
});

export const updateRoleSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  description: z.string().max(1000).optional(),
  permissions: z.array(z.string()).optional(),
});

export const grantBindingSchema = z.object({
  userId: objectId,
  roleId: objectId,
  scopeType,
  scopeId: objectId.optional(),
  expiresAt: z.coerce.date().optional(),
  reason: z.string().max(500).optional(),
});

export const revokeBindingSchema = z.object({
  reason: z.string().max(500).optional(),
});

export const listBindingsSchema = z.object({
  userId: objectId.optional(),
  scopeType: scopeType.optional(),
  scopeId: objectId.optional(),
  status: z.enum(["active", "pending_approval", "revoked"]).optional(),
});

export const explainSchema = z.object({
  userId: objectId,
  permission: z.string(),
  scopeType: scopeType.optional(),
  scopeId: objectId.optional(),
});
