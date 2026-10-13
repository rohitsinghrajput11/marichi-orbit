import { z } from "zod";
import { objectId } from "../../middleware/validate.middleware.js";

export const createRiskSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(5000).optional(),
  severity: z.enum(["low", "medium", "high", "critical"]).optional(),
  probability: z.enum(["low", "medium", "high"]).optional(),
  mitigation: z.string().max(5000).optional(),
  ownerId: objectId.optional(),
  dueDate: z.coerce.date().optional(),
});

export const updateRiskSchema = createRiskSchema.partial().extend({
  status: z.enum(["open", "mitigated", "closed"]).optional(),
});

export const listRisksSchema = z.object({
  status: z.enum(["open", "mitigated", "closed"]).optional(),
});
