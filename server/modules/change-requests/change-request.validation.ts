import { z } from "zod";
import { money } from "../../middleware/validate.middleware.js";

export const createSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(10000).optional(),
});

export const assessSchema = z.object({
  scopeImpact: z.string().min(1).max(10000),
  hoursImpact: z.number().min(-100000).max(100000),
  estimatedCost: money,
  newEndDate: z.coerce.date().optional(),
  proposedTasks: z.array(z.object({ title: z.string().min(1).max(200), estimateHours: z.number().min(0).optional() })).max(100).optional(),
});

export const decisionSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  reason: z.string().max(5000).optional(),
});

export const listSchema = z.object({
  status: z.enum(["raised", "impact_assessed", "internally_approved", "approved", "rejected_internal", "rejected_client", "withdrawn"]).optional(),
});
