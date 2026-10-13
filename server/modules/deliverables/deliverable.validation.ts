import { z } from "zod";
import { objectId } from "../../middleware/validate.middleware.js";

export const submitSchema = z.object({
  note: z.string().max(5000).optional(),
  attachmentIds: z.array(objectId).max(50).optional(),
});

export const decisionSchema = z.object({
  decision: z.enum(["accepted", "rejected"]),
  reason: z.string().max(5000).optional(),
});
