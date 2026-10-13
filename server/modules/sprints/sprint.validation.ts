import { z } from "zod";
import { objectId } from "../../middleware/validate.middleware.js";

export const createSprintSchema = z.object({
  name: z.string().min(1).max(120),
  goal: z.string().max(2000).optional(),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
});

export const updateSprintSchema = createSprintSchema.partial();

export const itemsSchema = z.object({
  itemIds: z.array(objectId).min(1).max(500),
});

export const closeSprintSchema = z.object({
  rollover: z.enum(["backlog", "next_sprint"]).default("backlog"),
  nextSprintId: objectId.optional(),
});
