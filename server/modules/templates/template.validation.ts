import { z } from "zod";
import { objectId } from "../../middleware/validate.middleware.js";

const milestone = z.object({
  key: z.string().min(1).max(40),
  name: z.string().min(1).max(200),
  kind: z.enum(["phase", "milestone"]).optional(),
  offsetDays: z.number().int().min(0).max(3650).optional(),
});

const workItem = z.object({
  key: z.string().min(1).max(40),
  parentKey: z.string().max(40).optional(),
  milestoneKey: z.string().max(40).optional(),
  type: z.enum(["epic", "user_story", "feature", "task", "subtask", "bug", "deliverable"]),
  title: z.string().min(1).max(200),
  description: z.string().max(20000).optional(),
  estimateHours: z.number().min(0).optional(),
  storyPoints: z.number().min(0).optional(),
  acceptanceCriteria: z.array(z.string().max(500)).max(50).optional(),
  checklist: z.array(z.string().max(500)).max(100).optional(),
  priority: z.enum(["critical", "high", "medium", "low"]).optional(),
  labels: z.array(z.string().min(1).max(40)).max(20).optional(),
  visibility: z.enum(["internal", "shared"]).optional(),
  customFields: z.record(z.string(), z.any()).optional(),
});

export const createTemplateSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  projectType: z.enum(["product", "service"]),
  milestones: z.array(milestone).max(100).optional(),
  workItems: z.array(workItem).max(500).optional(),
  customFields: z.array(z.object({ key: z.string(), value: z.any() })).optional(),
  wipLimits: z.partialRecord(z.enum(["backlog", "todo", "in_progress", "in_review", "blocked", "done"]), z.number().int().min(0).max(1000)).optional(),
});

export const updateTemplateSchema = createTemplateSchema.omit({ projectType: true }).partial().extend({
  status: z.enum(["active", "archived"]).optional(),
});

export const listTemplatesSchema = z.object({
  projectType: z.enum(["product", "service"]).optional(),
  status: z.enum(["active", "archived"]).optional(),
});

export const fromProjectSchema = z.object({
  projectId: objectId,
  name: z.string().min(1).max(200),
});
