import { z } from "zod";
import { objectId, pageQuery } from "../../middleware/validate.middleware.js";
import { WORK_ITEM_STATUSES, WORK_ITEM_TYPES } from "./work-item.model.js";

const recurrence = z.object({ frequency: z.enum(["daily", "weekly", "monthly"]), interval: z.number().int().min(1).max(12).default(1), until: z.coerce.date().optional() });

const checklist = z.array(z.union([z.string().min(1).max(500), z.object({ text: z.string().min(1).max(500), done: z.boolean() })])).max(100);

export const createWorkItemSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(50000).optional(),
  type: z.enum(WORK_ITEM_TYPES as [string, ...string[]]).default("task"),
  status: z.enum(["backlog", "todo"]).optional(),
  priority: z.enum(["critical", "high", "medium", "low"]).optional(),
  parentId: objectId.optional(),
  clientId: objectId.optional(),
  assigneeId: objectId.optional(),
  startDate: z.coerce.date().optional(),
  dueDate: z.coerce.date().optional(),
  estimateHours: z.number().min(0).max(10000).optional(),
  storyPoints: z.number().min(0).max(1000).optional(),
  acceptanceCriteria: z.array(z.string().min(1).max(500)).max(100).optional(),
  checklist: z.array(z.string().min(1).max(500)).max(100).optional(),
  visibility: z.enum(["internal", "shared"]).optional(),
  sprintId: objectId.optional(),
  releaseId: objectId.optional(),
  milestoneId: objectId.optional(),
  labels: z.array(z.string().max(50)).max(20).optional(),
  recurrence: recurrence.nullable().optional(),
  billable: z.boolean().optional(),
  severity: z.enum(["critical", "major", "minor", "trivial"]).optional(),
  stepsToReproduce: z.string().max(10000).optional(),
  environment: z.string().max(500).optional(),
  blockedReason: z.string().max(1000).optional(),
  blockedByUserId: objectId.optional(),
  blockedByEmail: z.string().email().optional(),
  blockedByName: z.string().max(200).optional(),
  clientEmail: z.string().email().optional(),
  customFields: z.record(z.string(), z.any()).optional(),
});

export const rescheduleSchema = z.object({
  startDate: z.coerce.date().nullable().optional(),
  dueDate: z.coerce.date().nullable().optional(),
  shiftDependents: z.boolean().optional(),
});

export const updateWorkItemSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(50000).optional(),
  status: z.enum(WORK_ITEM_STATUSES as [string, ...string[]]).optional(),
  priority: z.enum(["critical", "high", "medium", "low"]).optional(),
  parentId: objectId.nullable().optional(),
  clientId: objectId.nullable().optional(),
  assigneeId: objectId.nullable().optional(),
  startDate: z.coerce.date().nullable().optional(),
  dueDate: z.coerce.date().nullable().optional(),
  estimateHours: z.number().min(0).max(10000).optional(),
  storyPoints: z.number().min(0).max(1000).optional(),
  acceptanceCriteria: checklist.optional(),
  checklist: checklist.optional(),
  visibility: z.enum(["internal", "shared"]).optional(),
  sprintId: objectId.nullable().optional(),
  releaseId: objectId.nullable().optional(),
  milestoneId: objectId.nullable().optional(),
  labels: z.array(z.string().max(50)).max(20).optional(),
  recurrence: recurrence.nullable().optional(),
  billable: z.boolean().optional(),
  severity: z.enum(["critical", "major", "minor", "trivial"]).optional(),
  blockedReason: z.string().max(1000).optional(),
  blockedByUserId: objectId.nullable().optional(),
  blockedByEmail: z.string().email().nullable().optional(),
  blockedByName: z.string().max(200).nullable().optional(),
  clientEmail: z.string().email().nullable().optional(),
  clientDeliverableNote: z.string().max(10000).nullable().optional(),
  deliverableAttachmentId: objectId.nullable().optional(),
  customFields: z.record(z.string(), z.any()).optional(),
});

export const listWorkItemsSchema = pageQuery.extend({
  status: z.string().max(200).optional(),
  type: z.string().max(200).optional(),
  priority: z.enum(["critical", "high", "medium", "low"]).optional(),
  assigneeId: z.union([objectId, z.literal("none")]).optional(),
  sprintId: z.union([objectId, z.literal("backlog")]).optional(),
  milestoneId: objectId.optional(),
  releaseId: objectId.optional(),
  parentId: z.union([objectId, z.literal("root")]).optional(),
  visibility: z.enum(["internal", "shared"]).optional(),
  label: z.string().max(50).optional(),
  overdue: z.stringbool().optional(),
  needsReassignment: z.stringbool().optional(),
  includeArchived: z.stringbool().optional(),
  search: z.string().max(200).optional(),
  sort: z.enum(["createdAt", "-createdAt", "dueDate", "-dueDate", "priority", "-priority", "key", "-key", "updatedAt", "-updatedAt"]).optional(),
  groupBy: z.enum(["status", "assigneeId", "priority", "type"]).optional(),
});

export const myWorkSchema = z.object({
  includeDone: z.stringbool().optional(),
});

export const bulkCreateSchema = z.object({
  lines: z.array(z.string().min(1).max(200)).min(1).max(200),
  defaults: createWorkItemSchema.omit({ title: true }).partial().optional(),
});

export const bulkUpdateSchema = z.object({
  ids: z.array(objectId).min(1).max(200),
  changes: updateWorkItemSchema.pick({ status: true, assigneeId: true, startDate: true, dueDate: true, priority: true, sprintId: true, milestoneId: true, blockedReason: true }),
});

export const importSchema = z.object({
  csv: z.string().min(1).max(2_000_000).optional(),
  xlsx: z.string().min(1).max(4_000_000).optional(),
  dryRun: z.boolean().default(true),
}).refine((d) => d.csv || d.xlsx, "csv or xlsx is required");

export const moveSchema = z.object({
  targetProjectId: objectId,
});

export const watchSchema = z.object({
  userId: objectId.optional(),
});

export const dependencySchema = z.object({
  dependsOnWorkItemId: objectId,
  type: z.enum(["blocks", "relates_to", "duplicates"]).default("blocks"),
});

export const convertSchema = z.object({
  to: z.enum(["task", "change_request"]),
  dueDate: z.coerce.date().optional(),
  parentId: objectId.optional(),
  milestoneId: objectId.optional(),
});
