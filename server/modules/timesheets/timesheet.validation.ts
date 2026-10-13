import { z } from "zod";
import { objectId } from "../../middleware/validate.middleware.js";

export const weekQuerySchema = z.object({
  date: z.coerce.date().default(() => new Date()),
});

export const approveSchema = z.object({
  logIds: z.array(objectId).max(500).optional(),
});

export const rejectSchema = z.object({
  reason: z.string().min(3).max(1000),
  logIds: z.array(objectId).max(500).optional(),
});

export const unlockSchema = z.object({
  reason: z.string().min(3).max(1000),
});
