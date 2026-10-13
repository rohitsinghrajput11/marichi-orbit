import { z } from "zod";
import { money, objectId } from "../../middleware/validate.middleware.js";

export const createMilestoneSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(5000).optional(),
  kind: z.enum(["phase", "milestone"]).optional(),
  phaseId: objectId.optional(),
  ownerId: objectId.optional(),
  startDate: z.coerce.date().optional(),
  dueDate: z.coerce.date().optional(),
  isBillingMilestone: z.boolean().optional(),
  billingAmount: money.optional(),
});

export const updateMilestoneSchema = createMilestoneSchema.partial().extend({
  status: z.enum(["pending", "in_progress", "completed", "cancelled"]).optional(),
});
