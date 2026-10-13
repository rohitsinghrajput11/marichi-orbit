import { z } from "zod";

export const createReleaseSchema = z.object({
  name: z.string().min(1).max(120),
  version: z.string().min(1).max(40),
  description: z.string().max(5000).optional(),
  releaseDate: z.coerce.date().optional(),
});

export const updateReleaseSchema = createReleaseSchema.partial().extend({
  status: z.enum(["planned", "in_progress", "cancelled"]).optional(),
});
