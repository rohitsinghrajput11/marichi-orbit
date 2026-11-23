import { z } from "zod";

export const decisionSchema = z.object({
  decision: z.enum(["accepted", "rejected"]),
  reason: z.string().max(2000).optional(),
});

export const feedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(2000).optional(),
});
