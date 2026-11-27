import { z } from "zod";
import { objectId } from "../../middleware/validate.middleware.js";

const options = {
  taxPercent: z.number().min(0).max(100).optional(),
  dueInDays: z.number().int().min(0).max(365).optional(),
  notes: z.string().max(2000).optional(),
  includeExpenses: z.boolean().optional(),
};

export const fromMilestonesSchema = z.object({
  projectId: objectId,
  milestoneIds: z.array(objectId).min(1).max(50),
  ...options,
});

export const fromHoursSchema = z
  .object({
    projectId: objectId,
    from: z.coerce.date(),
    to: z.coerce.date(),
    ...options,
  })
  .refine((d) => d.to >= d.from, "To date must be after from date");

export const listSchema = z.object({
  projectId: objectId.optional(),
  clientId: objectId.optional(),
  status: z.enum(["draft", "sent", "paid", "void"]).optional(),
});

export const statusSchema = z.object({
  status: z.enum(["sent", "paid", "void"]),
});

export const emailSchema = z.object({
  to: z.email().optional(),
});
