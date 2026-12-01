import { z } from "zod";
import { objectId } from "../../middleware/validate.middleware.js";

const hours = z.number().min(0.25).max(24).multipleOf(0.25);

export const createTimeLogSchema = z.object({
  workItemId: objectId,
  date: z.coerce.date(),
  hours,
  billable: z.boolean().optional(),
  description: z.string().max(2000).optional(),
});

export const updateTimeLogSchema = z.object({
  date: z.coerce.date().optional(),
  hours: hours.optional(),
  billable: z.boolean().optional(),
  description: z.string().max(2000).optional(),
});

export const listTimeLogsSchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  projectId: objectId.optional(),
  workItemId: objectId.optional(),
  userId: objectId.optional(),
  status: z.enum(["draft", "submitted", "approved", "rejected"]).optional(),
});

export const startTimerSchema = z.object({
  workItemId: objectId,
});

export const stopTimerSchema = z.object({
  description: z.string().max(2000).optional(),
});
