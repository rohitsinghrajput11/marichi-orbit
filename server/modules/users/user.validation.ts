import { z } from "zod";
import { objectId, pageQuery } from "../../middleware/validate.middleware.js";

export const listUsersSchema = pageQuery.extend({
  status: z.enum(["invited", "active", "suspended", "deactivated"]).optional(),
  isExternal: z.enum(["true", "false"]).optional(),
  clientId: objectId.optional(),
  search: z.string().max(100).optional(),
});

export const inviteUserSchema = z.object({
  email: z.email(),
  name: z.string().min(1).max(120),
  roleId: objectId,
  scopeType: z.enum(["organization", "workspace", "client", "project", "work_item"]),
  scopeId: objectId.optional(),
  isExternal: z.boolean().optional(),
  clientId: objectId.optional(),
  isClientAdmin: z.boolean().optional(),
  designation: z.string().max(100).optional(),
  department: z.string().max(100).optional(),
  expiresAt: z.coerce.date().optional(),
});

export const bulkInviteSchema = z.object({
  csv: z.string().min(1).max(500000),
});

export const updateUserSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  phone: z.string().max(40).optional(),
  avatar: z.string().max(500).optional(),
  designation: z.string().max(100).optional(),
  department: z.string().max(100).optional(),
  capacityHoursPerWeek: z.number().min(0).max(80).optional(),
  isClientAdmin: z.boolean().optional(),
  emailNotifications: z.boolean().optional(),
});

export const statusSchema = z.object({
  reason: z.string().max(500).optional(),
});
