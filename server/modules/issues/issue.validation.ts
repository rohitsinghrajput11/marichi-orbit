import { z } from "zod";
import { objectId } from "../../middleware/validate.middleware.js";

export const createIssueSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(5000).optional(),
  severity: z.enum(["low", "medium", "high", "critical"]).optional(),
  ownerId: objectId.optional(),
  assigneeId: objectId.optional(),
  dueDate: z.coerce.date().optional(),
});

export const updateIssueSchema = createIssueSchema.partial().extend({
  status: z.enum(["open", "in_progress", "resolved", "closed"]).optional(),
  resolution: z.string().max(5000).optional(),
});

export const listIssuesSchema = z.object({
  status: z.enum(["open", "in_progress", "resolved", "closed"]).optional(),
  severity: z.enum(["low", "medium", "high", "critical"]).optional(),
});
